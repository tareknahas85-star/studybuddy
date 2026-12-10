import { useEffect, useRef, useState } from 'react'
import { analyzePage, askMila } from '../lib/ai.ts'
import type { LessonDraft } from '../lib/ai.ts'
import { saveImage } from '../lib/archive.ts'
import { COMPS } from '../lib/companions.ts'
import { computeMapNodes } from '../lib/flash.ts'
import { prepareImage } from '../lib/img.ts'
import { stickerSvg } from '../lib/rewards.ts'
import { matchesQuery } from '../lib/search.ts'
import { sfxTap } from '../lib/sfx.ts'
import type { Lesson, Memory, SignalKind, Student } from '../lib/store.ts'
import { uid } from '../lib/store.ts'
import { AR, Companion, Icon, Sheet, Sticker } from './ui.tsx'
import { AskBookSheet } from './LessonExtras.tsx'

interface ShotState {
  id: string
  blob: Blob
  dataUrl: string
  url: string
}

interface Props {
  student: Student
  memory: Memory
  apiKey: string
  book: { id: string; title: string; subject: string; color: string }
  cover: { color?: string; sticker?: string }
  lessons: Lesson[]
  onBack: () => void
  onSavePages: (drafts: LessonDraft[], imageIds: string[]) => void
  onAskSave: (draft: LessonDraft) => void
  onOpenLesson: (id: string) => void
  onSignal: (kind: SignalKind) => void
  onDelete: (id: string) => void
  onDecorate: () => void
  /** بيطلب رمز الأهل قبل ما ينفّذ (للحذف إذا الطالب مو مسموح إلو). */
  onNeedParent: (then: () => void) => void
}

const MAX_SHOTS = 3

/** جوّا الكتاب: غلاف بينفتح، فهرس بالدروس، تصوير صفحة أو أكتر، وسؤال عن الكتاب. */
export default function BookView(p: Props) {
  const { student, memory, apiKey, book, lessons } = p
  const comp = COMPS[student.comp]
  const [phase, setPhase] = useState<'closed' | 'opening' | 'open'>('closed')
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [shots, setShots] = useState<ShotState[]>([])
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [askOpen, setAskOpen] = useState(false)
  const [tocQuery, setTocQuery] = useState('')
  const [viewMode, setViewMode] = useState<'map' | 'list'>(() => (book.id === '' ? 'list' : 'map'))
  const shotsRef = useRef<ShotState[]>([])

  useEffect(() => {
    shotsRef.current = shots
  }, [shots])

  useEffect(() => {
    const a = window.setTimeout(() => setPhase('opening'), 250)
    const b = window.setTimeout(() => setPhase('open'), 1200)
    return () => {
      window.clearTimeout(a)
      window.clearTimeout(b)
    }
  }, [])

  useEffect(
    () => () => {
      for (const s of shotsRef.current) URL.revokeObjectURL(s.url)
    },
    [],
  )

  const coverColor = p.cover.color ?? book.color
  const settings = { grade: student.grade, comp: student.comp, name: student.name }
  const visibleLessons = tocQuery.trim() === '' ? lessons : lessons.filter((l) => matchesQuery(`${l.title} ${l.summary}`, tocQuery))
  const mapNodes = computeMapNodes(lessons)

  const ask = async (e: React.FormEvent) => {
    e.preventDefault()
    const q = question.trim()
    if (q.length < 3 || asking) return
    setAsking(true)
    setError('')
    setNotice('')
    const res = await askMila({ apiKey, settings, memory, question: q, bookTitle: book.title })
    setAsking(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    p.onSignal('asked')
    setQuestion('')
    p.onAskSave(res.data)
  }

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    setError('')
    setNotice('')
    const room = Math.max(0, MAX_SHOTS - shotsRef.current.length)
    if (room === 0) return
    const added: ShotState[] = []
    for (const file of files.slice(0, room)) {
      const prep = await prepareImage(file)
      if (!prep) {
        setError('ما قدرنا نفتح وحدة من الصور. جرّب صورة تانية من المعرض.')
        continue
      }
      added.push({ id: uid(), blob: prep.blob, dataUrl: prep.dataUrl, url: URL.createObjectURL(prep.blob) })
    }
    if (added.length > 0) setShots((prev) => [...prev, ...added].slice(0, MAX_SHOTS))
  }

  const dropShot = (id: string) => {
    setShots((prev) => {
      const target = prev.find((s) => s.id === id)
      if (target) URL.revokeObjectURL(target.url)
      return prev.filter((s) => s.id !== id)
    })
  }

  const analyze = async () => {
    if (shots.length === 0 || reading) return
    setReading(true)
    setError('')
    setNotice('')
    const res = await analyzePage({
      apiKey,
      settings,
      memory,
      images: shots.map((s) => s.dataUrl),
      bookTitle: book.id === '' ? undefined : book.title,
    })
    if (!res.ok) {
      setReading(false)
      setError(res.error)
      return
    }
    const storedIds: string[] = []
    for (const s of shots) {
      const ok = await saveImage(s.id, s.blob)
      if (ok) storedIds.push(s.id)
      URL.revokeObjectURL(s.url)
    }
    p.onSavePages(res.data.lessons, storedIds)
    p.onSignal('photos')
    setReading(false)
    setShots([])
    const n = res.data.lessons.length
    setNotice(n === 1 ? 'لزقنا الدرس بالفهرس، والصفحة محفوظة معو.' : `لقينا ${AR(n)} دروس ولزقناهم كلهم بالفهرس.`)
  }

  const target = lessons.find((l) => l.id === confirm)

  return (
    <main className="screen">
      <div className="book-stage">
        <div className="book-head">
          <button type="button" className="icon-btn" onClick={p.onBack} aria-label="رجوع للمكتب">
            <Icon name="back" size={22} sw={2.6} />
          </button>
          <div className="display" style={{ fontSize: 24, flex: 1 }}>
            {book.title}
          </div>
          {book.id !== '' && (
            <button type="button" className="btn small" onClick={p.onDecorate}>
              <Icon name="brush" size={20} /> زيّن الغلاف
            </button>
          )}
          {book.id !== '' && apiKey.trim() !== '' && lessons.length > 0 && (
            <button type="button" className="btn small" onClick={() => setAskOpen(true)}>
              <Icon name="smile" size={20} /> اسأل الكتاب
            </button>
          )}
          {askOpen && (
            <AskBookSheet
              student={student}
              memory={memory}
              apiKey={apiKey}
              bookTitle={book.title}
              pages={lessons.map((l) => ({ title: l.title, facts: [l.summary, ...l.steps].filter((x) => x !== '').join(' ') }))}
              onClose={() => setAskOpen(false)}
            />
          )}
        </div>

        <div className="book">
          {phase !== 'open' && (
            <div className={`cover ${phase === 'opening' ? 'open' : ''}`} style={{ background: coverColor }}>
              <div className="tape" style={{ top: 20, left: 26, transform: 'rotate(-12deg)' }} />
              <div className="cover-title">
                <div className="ct display">{book.title}</div>
                <div className="bold" style={{ fontSize: 16, textAlign: 'center' }}>
                  كتاب {student.name}
                </div>
              </div>
              <span className="svgwrap" dangerouslySetInnerHTML={{ __html: stickerSvg(p.cover.sticker ?? 'star', 90, 10) }} />
            </div>
          )}

          <div className="pages paper">
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <h2 className="display grow" style={{ margin: 0, fontSize: 28 }}>
                {viewMode === 'map' && book.id !== '' ? 'خريطة الرحلة 🗺️' : 'الفهرس'}
              </h2>
              {lessons.length > 0 && book.id !== '' && (
                <div className="map-toggle" role="tablist" aria-label="طريقة عرض الدروس">
                  <button
                    type="button"
                    role="tab"
                    className="btn small pick"
                    aria-selected={viewMode === 'map'}
                    aria-pressed={viewMode === 'map'}
                    onClick={() => {
                      sfxTap()
                      setViewMode('map')
                    }}
                  >
                    🗺️ الخريطة
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="btn small pick"
                    aria-selected={viewMode === 'list'}
                    aria-pressed={viewMode === 'list'}
                    onClick={() => {
                      sfxTap()
                      setViewMode('list')
                    }}
                  >
                    📋 الفهرس
                  </button>
                </div>
              )}
            </div>
            {viewMode === 'list' && lessons.length >= 5 && (
              <input
                className="input"
                style={{ minHeight: 44, fontSize: 16 }}
                value={tocQuery}
                onChange={(e) => setTocQuery(e.target.value)}
                placeholder="دوّر بعنوان الدرس…"
                aria-label="بحث بفهرس الدروس"
              />
            )}
            {lessons.length === 0 ? (
              <p className="muted bold" style={{ margin: 0, lineHeight: 1.7 }}>
                لسا ما في دروس. صوّر أول صفحة أو اسأل {comp.name} عن شي بالكتاب.
              </p>
            ) : viewMode === 'map' && book.id !== '' ? (
              <div className="adv-map" aria-label="محطات رحلة الكتاب">
                {mapNodes.map((node, i) => (
                  <div className={`adv-step ${i % 2 === 1 ? 'alt' : ''}`} key={node.lesson.id}>
                    {i > 0 && <div className="adv-connector" aria-hidden="true" />}
                    <button
                      type="button"
                      className={`adv-card ${node.status}`}
                      disabled={node.status === 'locked'}
                      onClick={() => {
                        sfxTap()
                        p.onOpenLesson(node.lesson.id)
                      }}
                    >
                      <span className="adv-badge">
                        {node.status === 'done' ? (
                          <Sticker id="star" size={38} rot={-6} />
                        ) : node.status === 'current' ? (
                          <Companion id={student.comp} acc={student.acc} size={46} mood="cheer" cls="bounce" />
                        ) : (
                          <Icon name="lock" size={20} />
                        )}
                      </span>
                      <span className="adv-info">
                        <b>
                          {AR(node.index + 1)}. {node.lesson.title}
                        </b>
                        <small>
                          {node.status === 'done'
                            ? 'نجحت ١٠٠٪ ✅ (اضغط للمراجعة)'
                            : node.status === 'current'
                              ? 'محطتك الحالية — افتح وتحدّى!'
                              : 'بتنفتح بعد ما تنجح بالمحطة اللي قبلها ١٠٠٪'}
                        </small>
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            ) : visibleLessons.length === 0 ? (
              <p className="muted bold" style={{ margin: 0 }}>
                ما لقينا درس بهالاسم. جرّب كلمة تانية.
              </p>
            ) : (
              <ol className="toc-list">
                {visibleLessons.map((l, i) => (
                  <li key={l.id} className="toc-item">
                    <button type="button" className="toc-row" onClick={() => p.onOpenLesson(l.id)}>
                      <span className="slot">
                        {l.done ? <Sticker id="star" size={44} rot={-8} /> : <span className="slot-dash" aria-label="لسا ما انحل" />}
                      </span>
                      <span className="toc-title">{l.title}</span>
                      <span className="lead" />
                      <span className="pg">{AR(visibleLessons.length - i)}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn tiny"
                      aria-label={`امسح ${l.title}`}
                      onClick={() => (student.canEdit ? setConfirm(l.id) : p.onNeedParent(() => setConfirm(l.id)))}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <div className="stack">
              <div className="row">
                <h3 className="display grow" style={{ margin: 0, fontSize: 20 }}>
                  صوّر صفحة
                </h3>
                {shots.length > 0 && (
                  <span className="muted bold" style={{ fontSize: 13 }}>
                    {AR(shots.length)} / {AR(MAX_SHOTS)} صفحات
                  </span>
                )}
              </div>
              {shots.length > 0 && (
                <>
                  <div className="shot-grid">
                    {shots.map((s, i) => (
                      <div className="shot-item" key={s.id}>
                        <img src={s.url} alt={`صفحة ${AR(i + 1)}`} />
                        <span className="shot-tag">صفحة {AR(i + 1)}</span>
                        {!reading && (
                          <button type="button" className="shot-rm" aria-label={`شيل صفحة ${AR(i + 1)}`} onClick={() => dropShot(s.id)}>
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="row" style={{ flexWrap: 'wrap' }}>
                    <button type="button" className="btn yellow grow" onClick={() => void analyze()} disabled={reading}>
                      {reading ? 'عم نقرا الصفحات…' : shots.length === 1 ? 'حلّل الصفحة' : `حلّل الصفحات (${AR(shots.length)})`}
                    </button>
                    {shots.length < MAX_SHOTS && !reading && (
                      <label className="btn small" style={{ cursor: 'pointer' }}>
                        <Icon name="plus" size={18} /> أضف صفحة
                        <input type="file" accept="image/*" capture="environment" onChange={(e) => void pick(e)} hidden />
                      </label>
                    )}
                  </div>
                  {reading && (
                    <div className="say-row">
                      <Companion id={student.comp} acc={student.acc} size={56} mood="think" />
                      <div className="bubble grow">عم بقرا الصفحات وبرتّب الدروس… لحظة.</div>
                    </div>
                  )}
                </>
              )}
              {shots.length === 0 && (
                <div className="row">
                  <label className="photo-card grow">
                    <Icon name="cam" size={28} sw={2} />
                    <span>كاميرا</span>
                    <input type="file" accept="image/*" capture="environment" onChange={(e) => void pick(e)} hidden />
                  </label>
                  <label className="photo-card grow">
                    <Icon name="img" size={28} sw={2} />
                    <span>من المعرض (لحد ٣)</span>
                    <input type="file" accept="image/*" multiple onChange={(e) => void pick(e)} hidden />
                  </label>
                </div>
              )}
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                صورة أو لحد ٣ صفحات متقابلة (كتاب، دفتر، أو سبورة).
              </p>
            </div>

            <form className="stack" onSubmit={(e) => void ask(e)}>
              <h3 className="display" style={{ margin: 0, fontSize: 20 }}>
                اسأل عن شي بالكتاب
              </h3>
              <div className="row">
                <input
                  className="input grow"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="مثلاً: شو المطلوب بالتمرين ٣؟"
                  maxLength={220}
                  aria-label="سؤال عن الكتاب"
                />
                <button className="btn yellow" type="submit" disabled={asking || question.trim().length < 3}>
                  {asking ? '…' : 'اشرح'}
                </button>
              </div>
            </form>

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {notice && <p className="ok">{notice}</p>}
          </div>
        </div>
      </div>

      {target && (
        <Sheet onClose={() => setConfirm(null)} label="مسح الدرس">
          <h2 className="display">نمسح «{target.title}»؟</h2>
          <p className="muted bold" style={{ margin: 0 }}>
            بيروح الدرس والصفحات المحفوظة معو.
          </p>
          <button
            type="button"
            className="btn accent"
            onClick={() => {
              p.onDelete(target.id)
              setConfirm(null)
            }}
          >
            امسح
          </button>
          <button type="button" className="btn ghost" onClick={() => setConfirm(null)}>
            لا، خلّيه
          </button>
        </Sheet>
      )}
    </main>
  )
}
