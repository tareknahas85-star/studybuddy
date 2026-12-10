import { useEffect, useMemo, useRef, useState } from 'react'
import { generateLessonExam, reexplain, storyFromLesson } from '../lib/ai.ts'
import { COMPS } from '../lib/companions.ts'
import type { CompMood } from '../lib/companions.ts'
import { prepareExamRun } from '../lib/exam.ts'
import type { ShuffledExamItem } from '../lib/exam.ts'
import { openExternal } from '../lib/external.ts'
import { sfxRight, sfxTap, sfxWin, sfxWrong } from '../lib/sfx.ts'
import { lessonImages } from '../lib/store.ts'
import type { ExamItem, Lesson, Memory, ReviewSeed, SignalKind, Student } from '../lib/store.ts'
import LessonChat from './LessonChat.tsx'
import { PodcastSheet } from './LessonExtras.tsx'
import Scratchpad from './Scratchpad.tsx'
import Shot from './Shot.tsx'
import SpeakButton from './SpeakButton.tsx'
import { AR, Companion, Confetti, Icon, Sticker } from './ui.tsx'

type Page = { t: 'intro' } | { t: 'step'; i: number } | { t: 'mcq'; i: number } | { t: 'spot' }
type Phase = 'learn' | 'exam-intro' | 'exam' | 'exam-fail'

export interface FinishInfo {
  sticker: string | null
  stars: number
  tired: boolean
  fresh: boolean
  /** حقق هدف الأسبوع بهالدرس: ستيكر إنجاز. */
  goal?: { sticker: string | null }
  /** ليش ما انعطت نجوم (سؤال حر، سريع، صفحة مكررة، أو سقف اليوم). */
  noStars?: string
}

interface Props {
  student: Student
  memory: Memory
  lesson: Lesson
  apiKey: string
  onBack: () => void
  onAnswer: (skill: string, ok: boolean, tag: string, seed?: ReviewSeed) => void
  onSignal: (k: SignalKind) => void
  onTime: (sec: number) => void
  onSaveExam?: (lessonId: string, exam: ExamItem[]) => void
  onFinish: (lessonId: string, right: number, total: number, secs: number, examPassed: boolean) => FinishInfo
  onAlbum: () => void
}

/** الدرس كقصة تفاعلية: شرح + تدريب، وبعدها امتحان فهم صعب ١٠٠٪ قبل الجائزة. */
export default function LessonPlayer(p: Props) {
  const { student, memory, lesson, apiKey } = p
  const comp = COMPS[student.comp]
  const pages = useMemo<Page[]>(() => {
    const out: Page[] = [{ t: 'intro' }]
    lesson.steps.forEach((_, i) => out.push({ t: 'step', i }))
    lesson.quiz.forEach((_, i) => out.push({ t: 'mcq', i }))
    if (lesson.spot) out.push({ t: 'spot' })
    return out
  }, [lesson])

  const images = useMemo(() => lessonImages(lesson), [lesson])

  const [phase, setPhase] = useState<Phase>('learn')
  const [idx, setIdx] = useState(0)
  const [alt, setAlt] = useState<Record<number, string>>({})
  const [altBusy, setAltBusy] = useState(false)
  const [altErr, setAltErr] = useState('')
  const [triedByPage, setTriedByPage] = useState<Record<number, number[]>>({})
  const [solvedByPage, setSolvedByPage] = useState<Record<number, boolean>>({})
  const [shake, setShake] = useState<number | null>(null)
  const [flip, setFlip] = useState(false)
  const [showPage, setShowPage] = useState(false)
  const [chat, setChat] = useState(false)
  const [pod, setPod] = useState(false)
  const [story, setStory] = useState('')
  const [storyBusy, setStoryBusy] = useState(false)
  const [storyErr, setStoryErr] = useState('')
  const [result, setResult] = useState<FinishInfo | null>(null)
  const [padOpen, setPadOpen] = useState(false)

  // حالة امتحان الإتقان النهائي
  const [examPrepBusy, setExamPrepBusy] = useState(false)
  const [examRun, setExamRun] = useState<ShuffledExamItem[]>([])
  const [examIdx, setExamIdx] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [examAnswers, setExamAnswers] = useState<number[]>([])
  const [examFails, setExamFails] = useState<ShuffledExamItem[]>([])
  const [examScore, setExamScore] = useState({ right: 0, total: 0 })

  const last = useRef(Date.now())
  const activeRef = useRef(0)
  const timeRef = useRef(p.onTime)
  timeRef.current = p.onTime

  const tried = triedByPage[idx] ?? []
  const solved = solvedByPage[idx] === true

  const flush = () => {
    const sec = Math.min(120, Math.round((Date.now() - last.current) / 1000))
    last.current = Date.now()
    activeRef.current += sec
    if (sec > 0) timeRef.current(sec)
  }
  const flushRef = useRef(flush)
  flushRef.current = flush

  useEffect(() => {
    p.onSignal('text')
    return () => flushRef.current()
    // مرة وحدة عند فتح الدرس وعند إغلاقو.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const goPrev = () => {
    if (idx <= 0) return
    sfxTap()
    flush()
    setShake(null)
    setAltErr('')
    setFlip(true)
    setIdx(idx - 1)
  }

  const openExamGate = async () => {
    sfxTap()
    flush()
    setPhase('exam-intro')
    if ((!lesson.exam || lesson.exam.length < 2) && apiKey.trim() !== '') {
      setExamPrepBusy(true)
      const res = await generateLessonExam({
        apiKey,
        settings: { grade: student.grade, comp: student.comp, name: student.name },
        memory,
        lesson,
      })
      setExamPrepBusy(false)
      if (res.ok) p.onSaveExam?.(lesson.id, res.data)
    }
  }

  const goNext = () => {
    sfxTap()
    flush()
    setShake(null)
    setAltErr('')
    setFlip(true)
    if (idx + 1 < pages.length) {
      setIdx(idx + 1)
      return
    }
    void openExamGate()
  }

  const startExam = () => {
    sfxTap()
    flush()
    const run = prepareExamRun(lesson)
    setExamRun(run)
    setExamIdx(0)
    setPicked(null)
    setExamAnswers([])
    setExamFails([])
    setPhase('exam')
  }

  const confirmExamAnswer = () => {
    if (picked === null) return
    sfxTap()
    flush()
    const nextAnswers = [...examAnswers, picked]
    if (examIdx + 1 < examRun.length) {
      setExamAnswers(nextAnswers)
      setExamIdx(examIdx + 1)
      setPicked(null)
      return
    }
    const wrongItems = examRun.filter((q, i) => nextAnswers[i] !== q.answer)
    const rightCount = examRun.length - wrongItems.length
    setExamScore({ right: rightCount, total: examRun.length })
    if (wrongItems.length === 0) {
      sfxWin()
      setResult(p.onFinish(lesson.id, rightCount, examRun.length, activeRef.current, true))
    } else {
      sfxWrong()
      setExamFails(wrongItems)
      setPhase('exam-fail')
    }
  }

  const backToExplain = () => {
    sfxTap()
    flush()
    setPhase('learn')
    setIdx(lesson.steps.length > 0 ? 1 : 0)
    setShake(null)
    setAltErr('')
  }

  const retryLine = (n: number): string => {
    const hint = lesson.hints.length > 0 ? lesson.hints[Math.min(n - 1, lesson.hints.length - 1)] : ''
    return `${comp.lines.retry} ${hint}`.trim()
  }

  const explainAgain = async (i: number) => {
    setAltErr('')
    if (alt[i]) {
      setAlt((a) => {
        const { [i]: dropped, ...rest } = a
        void dropped
        return rest
      })
      return
    }
    if (apiKey.trim() === '') {
      setAltErr('بدّي مفتاح جيميني من قسم الأهل لأشرح بطريقة تانية.')
      return
    }
    setAltBusy(true)
    const res = await reexplain({
      apiKey,
      settings: { grade: student.grade, comp: student.comp, name: student.name },
      memory,
      lessonTitle: lesson.title,
      step: lesson.steps[i],
    })
    setAltBusy(false)
    if (!res.ok) {
      setAltErr(res.error)
      return
    }
    setAlt((a) => ({ ...a, [i]: res.data }))
  }

  const answerMcq = (i: number, item: Lesson['quiz'][number]) => {
    if (solved || tried.includes(i)) return
    const correct = item.answer
    const errs = item.errs
    if (i === correct) {
      sfxRight()
      p.onAnswer(lesson.title, tried.length === 0, '')
      setSolvedByPage((prev) => ({ ...prev, [idx]: true }))
      setShake(null)
    } else {
      sfxWrong()
      p.onAnswer(lesson.title, false, errs?.[i] ?? '', {
        lessonId: lesson.id,
        q: item.q,
        options: item.options,
        answer: item.answer,
        why: item.why,
      })
      setTriedByPage((prev) => ({ ...prev, [idx]: [...(prev[idx] ?? []), i] }))
      setShake(i)
      p.onSignal('hints')
    }
  }

  const answerSpot = (i: number, bad: number) => {
    if (solved || tried.includes(i)) return
    if (i === bad) {
      sfxRight()
      p.onAnswer(lesson.title, tried.length === 0, '')
      setSolvedByPage((prev) => ({ ...prev, [idx]: true }))
      setShake(null)
    } else {
      sfxWrong()
      p.onAnswer(lesson.title, false, 'ما راجع الخطوات منيح')
      setTriedByPage((prev) => ({ ...prev, [idx]: [...(prev[idx] ?? []), i] }))
      setShake(i)
    }
  }

  if (result) {
    return (
      <main className="screen paper">
        <Confetti />
        <div className="done-wrap">
          <span className="exam-banner">
            <Icon name="trophy" size={18} /> علامة كاملة ١٠٠٪ بالامتحان!
          </span>
          <Companion id={student.comp} acc={student.acc} size={120} mood="cheer" cls="bounce" />
          <h2 className="display">{result.fresh ? (result.sticker ? 'ستيكر جديد لدفترك!' : 'برافو، أثبتّ فهمك ١٠٠٪!') : 'نجحت بالامتحان من جديد، بطل!'}</h2>
          {result.fresh && result.sticker && (
            <div className="reward">
              <Sticker id={result.sticker} size={130} rot={-10} />
            </div>
          )}
          {result.stars > 0 && result.sticker === null && <p className="muted bold">جمعت كل الستيكرات، يا بطل!</p>}
          {result.goal && (
            <div className="why" style={{ maxWidth: 320 }}>
              <b>حققت هدف الأسبوع!</b> ربحت ستيكر إنجاز
              {result.goal.sticker && (
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
                  <Sticker id={result.goal.sticker} size={80} rot={6} />
                </div>
              )}
            </div>
          )}
          {result.stars > 0 && (
            <div className="muted bold" style={{ fontSize: 18 }}>
              +{AR(result.stars)} {result.stars === 1 ? 'نجمة' : 'نجمات'} ({AR(examScore.right)} من {AR(examScore.total)} صح بالامتحان)
            </div>
          )}
          {result.fresh && result.stars === 0 && result.noStars && (
            <div className="hint" style={{ maxWidth: 320 }}>
              {result.noStars}
            </div>
          )}
          {result.tired && (
            <div className="note" style={{ maxWidth: 320 }}>
              <div className="tape" style={{ top: -10, left: '40%' }} />
              {comp.lines.rest}
            </div>
          )}
          {apiKey.trim() !== '' &&
            (story !== '' ? (
              <div className="why" style={{ maxWidth: 320 }}>
                {story}
              </div>
            ) : (
              <button
                type="button"
                className="btn small"
                disabled={storyBusy}
                onClick={() => {
                  setStoryBusy(true)
                  setStoryErr('')
                  void storyFromLesson({
                    apiKey,
                    settings: { grade: student.grade, comp: student.comp, name: student.name },
                    memory,
                    lessonTitle: lesson.title,
                    facts: [lesson.summary, ...lesson.steps].filter((x) => x !== '').join(' '),
                  }).then((r) => {
                    setStoryBusy(false)
                    if (r.ok) setStory(r.data)
                    else setStoryErr(r.error)
                  })
                }}
              >
                {storyBusy ? '…' : 'احكيلي قصة من الدرس'}
              </button>
            ))}
          {storyErr && (
            <p className="error" role="alert">
              {storyErr}
            </p>
          )}
          <button type="button" className="btn yellow" style={{ minWidth: 240 }} onClick={result.fresh && result.sticker ? p.onAlbum : p.onBack}>
            {result.fresh && result.sticker ? 'لزّقو بالألبوم' : 'رجوع'}
          </button>
          {result.fresh && result.sticker && (
            <button type="button" className="btn ghost" onClick={p.onBack}>
              رجوع للكتاب
            </button>
          )}
        </div>
      </main>
    )
  }

  let body: React.ReactNode = null
  let pct = Math.round(((idx + 1) / (pages.length + 1)) * 100)

  if (phase === 'exam-intro') {
    pct = 90
    body = (
      <div className="exam-card">
        <span className="exam-banner">
          <Icon name="trophy" size={18} /> التحدّي النهائي
        </span>
        <div className="say-row">
          <Companion id={student.comp} acc={student.acc} size={86} mood="cheer" cls="bounce" />
          <div className="bubble grow">
            هلق وقت الجد يا بطل! جاوب على كل أسئلة الفحص صح ١٠٠٪ بلا تلميحات لتفتح الجايزة والنجوم. إذا غلطت بسؤال، منرجع منراجع الشرح سوا!
          </div>
        </div>
        {examPrepBusy ? (
          <p className="muted bold" style={{ margin: 0, textAlign: 'center' }}>
            عم نحضّر أسئلة التحدّي الصعبة…
          </p>
        ) : (
          <div className="page-foot">
            <button type="button" className="btn" onClick={backToExplain}>
              <Icon name="back" size={20} /> راجع الشرح الأول
            </button>
            <button type="button" className="btn yellow" onClick={startExam}>
              بلّش الامتحان 🔥
            </button>
          </div>
        )}
      </div>
    )
  } else if (phase === 'exam') {
    const q = examRun[examIdx]
    pct = Math.round(((pages.length + (examIdx + 1) / Math.max(1, examRun.length)) / (pages.length + 1)) * 100)
    body = (
      <>
        <span className="exam-banner">
          <Icon name="shield" size={18} /> امتحان الفهم — سؤال {AR(examIdx + 1)} من {AR(examRun.length)} (مطلوب ١٠٠٪)
        </span>
        <div className="say-row">
          <Companion id={student.comp} acc={student.acc} size={64} mood="think" />
          <div className="bubble grow">{q.q}</div>
        </div>
        <div className="opts">
          {q.options.map((o, i) => (
            <button
              key={`${examIdx}-${i}`}
              type="button"
              className={`opt ${picked === i ? 'picked' : ''}`}
              aria-pressed={picked === i}
              onClick={() => {
                sfxTap()
                setPicked(i)
              }}
            >
              <span>{o}</span>
              {picked === i && <Icon name="check" size={22} sw={2.8} />}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn small"
          onClick={() => {
            sfxTap()
            setPadOpen((v) => !v)
          }}
        >
          ✏️ {padOpen ? 'خبّي لوح الحل' : 'لوح مسودة للحل بإيدك'}
        </button>
        {padOpen && <Scratchpad key={`pad-${phase}-${idx}-${examIdx}`} />}
        <div className="page-foot">
          <button type="button" className="btn yellow" disabled={picked === null} onClick={confirmExamAnswer}>
            {examIdx + 1 < examRun.length ? 'ثبّت الجواب التالي' : 'سلّم الامتحان 🎯'}
          </button>
        </div>
      </>
    )
  } else if (phase === 'exam-fail') {
    pct = 85
    const uniqueFocus = [...new Set(examFails.map((w) => w.focus))]
    body = (
      <div className="exam-card">
        <span className="exam-banner" style={{ background: 'var(--peach)' }}>
          جبت {AR(examScore.right)} من {AR(examScore.total)} — الجايزة بدها ١٠٠٪!
        </span>
        <div className="say-row">
          <Companion id={student.comp} acc={student.acc} size={82} mood="think" />
          <div className="bubble grow">
            لسا في فكرة بدها تثبيت قبل ما تاخد الجايزة! ارجع للشرح بتركيز، وبعدها ارجع جيب العلامة الكاملة.
          </div>
        </div>
        <div className="warn-box">
          <b>راجع هالنقاط بالشرح:</b>
          <ul className="exam-fail-list">
            {uniqueFocus.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        <button type="button" className="btn yellow" onClick={backToExplain}>
          <Icon name="book" size={20} /> ارجع لمرحلة الشرح وافهم الدرس
        </button>
      </div>
    )
  } else {
    const page = pages[idx]
    const spoken = [lesson.summary, ...lesson.steps].filter((x) => x !== '').join('. ')
    const mood: CompMood = solved ? 'cheer' : tried.length > 0 ? 'think' : 'happy'
    const nextLabel = idx + 1 < pages.length ? 'الصفحة الجاية' : 'فوت عالامتحان النهائي 🏆'
    const ytHref = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${lesson.videoQuery || `${lesson.subject} ${lesson.title}`} للأطفال شرح مبسط`)}`

    const chatBtn =
      apiKey.trim() !== '' ? (
        <button type="button" className="btn small" onClick={() => setChat(true)}>
          <Icon name="smile" size={20} /> ناقش {comp.name} بالدرس
        </button>
      ) : null

    const prevBtn =
      idx > 0 ? (
        <button type="button" className="btn" onClick={goPrev}>
          <Icon name="back" size={20} sw={2.6} /> السابق
        </button>
      ) : null

    if (page.t === 'intro') {
      body = (
        <>
          <div className="intro">
            <Companion id={student.comp} acc={student.acc} size={140} cls="bounce" mood="happy" />
            <div className="bubble" style={{ width: '100%' }}>
              {lesson.summary || lesson.title}
            </div>
          </div>
          <SpeakButton key="intro" text={spoken} apiKey={apiKey} voice={student.voice} name={comp.name} onPlay={() => p.onSignal('voice')} />
          {chatBtn}
          {apiKey.trim() !== '' && (
            <button type="button" className="btn small" onClick={() => setPod(true)}>
              <Icon name="speaker" size={20} /> بودكاست الدرس
            </button>
          )}
          {images.length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              <button type="button" className="btn small" onClick={() => setShowPage(!showPage)}>
                <Icon name="img" size={20} /> {showPage ? 'خبّي الصفحات' : images.length === 1 ? 'شوف الصفحة' : `شوف الصفحات (${AR(images.length)})`}
              </button>
              {showPage && (
                <div className="stack" style={{ gap: 12 }}>
                  {images.map((imgId, i) => (
                    <div className="taped-photo" key={imgId}>
                      <div className="tape" style={{ top: -10, left: '30%', transform: 'rotate(-4deg)' }} />
                      <Shot id={imgId} alt={images.length === 1 ? `صفحة ${lesson.title}` : `صفحة ${AR(i + 1)} من ${lesson.title}`} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="page-foot">
            {student.allowYoutube === true && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  p.onSignal('video')
                  openExternal(ytHref)
                }}
              >
                <Icon name="play" size={20} /> فيديو
              </button>
            )}
            <button type="button" className="btn yellow" onClick={goNext}>
              يلا <Icon name="fwd" size={20} sw={2.8} />
            </button>
          </div>
        </>
      )
    } else if (page.t === 'step') {
      const text = alt[page.i] ?? lesson.steps[page.i]
      body = (
        <>
          <div className="say-row">
            <Companion id={student.comp} acc={student.acc} size={70} mood={altBusy ? 'think' : 'happy'} />
            <div className="bubble grow">{altBusy ? 'لحظة، عم فكّر بطريقة تانية…' : text}</div>
          </div>
          <SpeakButton
            key={`s${page.i}${alt[page.i] ? 'a' : ''}`}
            text={text}
            apiKey={apiKey}
            voice={student.voice}
            name={comp.name}
            onPlay={() => p.onSignal('voice')}
          />
          {chatBtn}
          <button type="button" className="btn small" onClick={() => void explainAgain(page.i)} disabled={altBusy}>
            <Icon name="bulb" size={18} /> {alt[page.i] ? 'الشرح الأصلي' : 'ما فهمت، اشرح غير شكل'}
          </button>
          {altErr && (
            <p className="error" role="alert">
              {altErr}
            </p>
          )}
          <div className="page-foot">
            {prevBtn}
            <button type="button" className="btn yellow" onClick={goNext}>
              {idx + 1 < pages.length ? 'فهمت' : 'فوت عالامتحان النهائي 🏆'} <Icon name="check" size={20} sw={2.8} />
            </button>
          </div>
        </>
      )
    } else if (page.t === 'mcq') {
      const item = lesson.quiz[page.i]
      body = (
        <>
          <div className="say-row">
            <Companion id={student.comp} acc={student.acc} size={64} mood={mood} />
            <div className="bubble grow">{item.q}</div>
          </div>
          <div className="opts">
            {item.options.map((o, i) => {
              const wrong = tried.includes(i)
              const ok = solved && i === item.answer
              return (
                <button
                  key={o}
                  type="button"
                  className={`opt ${wrong ? 'wrong' : ''} ${ok ? 'right' : ''} ${shake === i ? 'shake' : ''}`}
                  disabled={wrong || solved}
                  onClick={() => answerMcq(i, item)}
                >
                  <span>{o}</span>
                  {ok && <Icon name="check" size={24} sw={3} />}
                </button>
              )
            })}
          </div>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              sfxTap()
              setPadOpen((v) => !v)
            }}
          >
            ✏️ {padOpen ? 'خبّي لوح الحل' : 'لوح مسودة للحل بإيدك'}
          </button>
          {padOpen && <Scratchpad key={`pad-${phase}-${idx}-${examIdx}`} />}
          {!solved && tried.length > 0 && (
            <div className="hint">
              <Icon name="bulb" size={20} /> {retryLine(tried.length)}
            </div>
          )}
          {solved && (
            <div className="why">
              <b>{comp.lines.win}</b> {item.why}
            </div>
          )}
          <div className="page-foot">
            {prevBtn}
            {solved && (
              <button type="button" className="btn yellow" onClick={goNext}>
                {nextLabel} <Icon name="fwd" size={20} sw={2.8} />
              </button>
            )}
          </div>
        </>
      )
    } else if (lesson.spot) {
      const sp = lesson.spot
      body = (
        <>
          <div className="say-row">
            <Companion id={student.comp} acc={student.acc} size={64} mood={solved ? 'wow' : 'think'} />
            <div className="bubble grow">{sp.q}</div>
          </div>
          <div className="spot-lines">
            {sp.lines.map((l, i) => (
              <button
                key={l}
                type="button"
                className={`spot-line ${solved && i === sp.bad ? 'right' : ''} ${tried.includes(i) ? 'wrong' : ''} ${shake === i ? 'shake' : ''}`}
                disabled={solved || tried.includes(i)}
                onClick={() => answerSpot(i, sp.bad)}
              >
                <span className="n">{AR(i + 1)}</span>
                <span>{l}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              sfxTap()
              setPadOpen((v) => !v)
            }}
          >
            ✏️ {padOpen ? 'خبّي لوح الحل' : 'لوح مسودة للحل بإيدك'}
          </button>
          {padOpen && <Scratchpad key={`pad-${phase}-${idx}-${examIdx}`} />}
          {!solved && tried.length > 0 && (
            <div className="hint">
              <Icon name="bulb" size={20} /> هاي الخطوة صح. {retryLine(tried.length)}
            </div>
          )}
          {solved && (
            <div className="why">
              <b>{comp.lines.win}</b> {sp.why}
            </div>
          )}
          <div className="page-foot">
            {prevBtn}
            {solved && (
              <button type="button" className="btn yellow" onClick={goNext}>
                {nextLabel} <Icon name="fwd" size={20} sw={2.8} />
              </button>
            )}
          </div>
        </>
      )
    }
  }

  return (
    <main className="screen">
      <div className="lesson-top">
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            flush()
            p.onBack()
          }}
          aria-label="سكّر الدرس"
        >
          <Icon name="back" size={22} sw={2.6} />
        </button>
        <div className="display lesson-name">{lesson.title}</div>
        <div className="tabs" role="img" aria-label={phase === 'learn' ? `صفحة ${AR(idx + 1)} من ${AR(pages.length)}` : 'الامتحان النهائي'}>
          {pages.map((_, i) => (
            <span key={i} className={`tab ${phase !== 'learn' || i < idx ? 'done' : i === idx ? 'now' : ''}`} />
          ))}
          <span className={`tab boss ${phase !== 'learn' ? 'now' : ''}`} title="الامتحان النهائي" />
        </div>
      </div>
      <div className="lesson-prog" aria-hidden="true">
        <div className="lesson-prog-bar" style={{ width: `${pct}%` }} />
      </div>
      <div className={`page paper ${flip ? 'flip' : ''}`} key={`${phase}-${idx}-${examIdx}`}>
        {body}
      </div>
      {chat && (
        <LessonChat student={student} memory={memory} lesson={lesson} apiKey={apiKey} onClose={() => setChat(false)} onVoiceUse={() => p.onSignal('voice')} />
      )}
      {pod && (
        <PodcastSheet
          student={student}
          memory={memory}
          apiKey={apiKey}
          lessonTitle={lesson.title}
          facts={[lesson.summary, ...lesson.steps].filter((x) => x !== '').join(' ')}
          onClose={() => setPod(false)}
        />
      )}
    </main>
  )
}
