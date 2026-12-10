import { useState } from 'react'
import { COMPS } from '../lib/companions.ts'
import { BOOK_COLORS, SKINS, STICKER_TOTAL, SUBJECT_COLOR, levelOf, nextUnlock } from '../lib/rewards.ts'
import { isSfxEnabled, setSfxEnabled, sfxTap } from '../lib/sfx.ts'
import { speechReady, speak } from '../lib/speech.ts'
import { currentStreak } from '../lib/store.ts'
import type { Book, Lesson, Progress, Student } from '../lib/store.ts'
import type { UpdateInfo } from '../lib/update.ts'
import { UpdateBanner } from './UpdateBanner.tsx'
import { AR, Avatar, Companion, Icon, Sticker } from './ui.tsx'

export type DeskTab = 'desk' | 'practice' | 'rewards'

const PLANT_LABEL = ['بذرة', 'نبتت!', 'عم تكبر', 'زهّرت!']

function Plant({ stage }: { stage: number }) {
  const parts = [
    '<ellipse cx="40" cy="60" rx="4" ry="3" fill="#9A6332" stroke="#2B2A33" stroke-width="2"/>',
    '<path d="M40 62V48" stroke="#2B2A33" stroke-width="3"/><path d="M40 52c-8 0-12-5-12-10 7 0 11 4 12 10z" fill="#9BE3C4" stroke="#2B2A33" stroke-width="2.5"/>',
    '<path d="M40 62V36" stroke="#2B2A33" stroke-width="3"/><path d="M40 52c-10 0-15-6-15-12 9 0 14 5 15 12zM40 44c9-1 13-7 13-13-8 1-12 6-13 13z" fill="#9BE3C4" stroke="#2B2A33" stroke-width="2.5"/>',
    '<path d="M40 62V30" stroke="#2B2A33" stroke-width="3"/><path d="M40 54c-10 0-15-6-15-12 9 0 14 5 15 12zM40 46c9-1 13-7 13-13-8 1-12 6-13 13z" fill="#9BE3C4" stroke="#2B2A33" stroke-width="2.5"/><g fill="#fff" stroke="#2B2A33" stroke-width="2"><circle cx="40" cy="18" r="6"/><circle cx="32" cy="24" r="6"/><circle cx="48" cy="24" r="6"/><circle cx="35" cy="32" r="6"/><circle cx="45" cy="32" r="6"/></g><circle cx="40" cy="26" r="4.5" fill="#FFE36E" stroke="#2B2A33" stroke-width="2"/>',
  ]
  const s = Math.min(3, stage)
  const pot =
    '<path d="M22 70h36l-5 26H27z" fill="#FFB680" stroke="#2B2A33" stroke-width="3" stroke-linejoin="round"/><rect x="18" y="62" width="44" height="10" rx="3" fill="#FF8FA3" stroke="#2B2A33" stroke-width="3"/>'
  return (
    <svg
      role="img"
      aria-label={`نبتتك: ${PLANT_LABEL[s]}`}
      width="36"
      height="44"
      viewBox="0 0 80 100"
      dangerouslySetInnerHTML={{ __html: parts[s] + pot }}
    />
  )
}

interface Props {
  tab: DeskTab
  onTab: (t: DeskTab) => void
  student: Student
  progress: Progress
  books: Book[]
  lessons: Lesson[]
  hwPending: number
  limitReached: boolean
  tired: boolean
  onWho: () => void
  onParent: () => void
  onBook: (id: string) => void
  onContinue: (lessonId: string, bookId: string) => void
  onAlbum: () => void
  onGame: () => void
  onFlash: () => void
  onCare: () => void
  onCustomize: () => void
  onAsk: () => void
  onAddBook: () => void
  onAddStarter: () => void
  onSnap: () => void
  onHw: () => void
  onPlant: () => void
  dueCount: number
  goal: { count: number; target: number; claimed: boolean }
  onReview: () => void
  onTeach: () => void
  onRead: () => void
  onMissions: () => void
  update: UpdateInfo | null
  onUpdateLater: () => void
}

/** المكتب: ٣ تبويبات نضيفة للطالب (المكتب، تدرّب، جوائزي). */
export default function Desk(p: Props) {
  const { student: s, progress, books, lessons, tab } = p
  const comp = COMPS[s.comp]
  const next = lessons.find((l) => !l.done)
  const doneN = progress.lessonsDone
  const lv = levelOf(progress.stars)
  const nu = nextUnlock(progress)
  const streak = currentStreak(progress)
  const skinName = SKINS.find((k) => k.id === s.skin)?.n ?? 'دفتر المدرسة'
  const [sfxOn, setSfxOn] = useState(() => isSfxEnabled())

  const toggleSfx = () => {
    const nextSfx = !sfxOn
    setSfxEnabled(nextSfx)
    setSfxOn(nextSfx)
    if (nextSfx) sfxTap()
  }

  let note: string
  if (p.limitReached || p.tired) note = comp.lines.rest
  else if (p.hwPending > 0) note = 'في واجب جديد من الأهل! شوف الزر الأصفر تحت.'
  else if (lessons.length === 0) note = comp.lines.hi(s.name)
  else if (next) note = comp.lines.back(s.name, next.title)
  else note = 'خلّصت كل الدروس! صوّر صفحة جديدة ومنعملها درس.'

  const free = lessons.filter((l) => l.bookId === '')
  const shelf: Array<{ id: string; title: string; subject: string; count: number; done: number }> = []
  if (free.length > 0) shelf.push({ id: '', title: 'أسئلتي', subject: 'سؤال', count: free.length, done: free.filter((l) => l.done).length })
  books.forEach((b) => {
    const ls = lessons.filter((l) => l.bookId === b.id)
    shelf.push({ id: b.id, title: b.title, subject: b.subject, count: ls.length, done: ls.filter((l) => l.done).length })
  })

  const levelPct =
    lv.next === null ? 100 : Math.min(100, Math.max(8, Math.round((progress.stars / lv.next) * 100)))

  return (
    <main className="screen with-bnav">
      <div className="topbar">
        <button type="button" className="me" onClick={p.onWho} aria-label="تبديل الطالب">
          <Avatar av={s.av} name={s.name} />
          <span>{s.name}</span>
        </button>
        {streak > 0 && (
          <span className="streak-pill" aria-label={`سلسلة ${AR(streak)} أيام`}>
            <Icon name="flame" size={16} sw={2.2} />
            {AR(streak)}
          </span>
        )}
        <div className="stars">
          <Icon name="star" size={18} sw={1.6} fill="#fff" stroke="#2B2A33" />
          <span>{AR(progress.stars)}</span>
        </div>
        <button type="button" className="icon-btn" onClick={toggleSfx} aria-label={sfxOn ? 'اكتم المؤثرات الصوتية' : 'شغّل المؤثرات الصوتية'} aria-pressed={sfxOn}>
          <Icon name={sfxOn ? 'speaker' : 'mute'} size={20} />
        </button>
        <button type="button" className="icon-btn" onClick={p.onParent} aria-label="قسم الأهل">
          <Icon name="lock" size={20} />
        </button>
      </div>

      {p.update && <UpdateBanner info={p.update} onLater={p.onUpdateLater} />}

      {tab === 'desk' && (
        <>
          {p.hwPending > 0 && (
            <div className="continue">
              <button type="button" className="btn yellow" onClick={p.onHw}>
                <span>واجب من الأهل ({AR(p.hwPending)})</span>
                <Icon name="send" size={24} sw={2.4} />
              </button>
            </div>
          )}

          <section className="hero-card" aria-label="رفيقك اليوم">
            <div className="hero-top">
              <div className="note grow">
                <div className="tape pinky" style={{ top: -10, right: '25%', transform: 'rotate(-5deg)' }} />
                {note}
                {speechReady() && (
                  <button type="button" className="speak-btn" aria-label="اسمع" onClick={() => speak(note)}>
                    <Icon name="speaker" size={20} sw={2} />
                  </button>
                )}
              </div>
              <button type="button" className="buddy-spot" onClick={p.onCare} aria-label={`دلّل ${comp.name}`}>
                <Companion id={s.comp} acc={s.acc} size={96} mood={doneN > 0 ? 'happy' : 'cheer'} cls={doneN > 0 ? 'idle' : 'bounce'} />
              </button>
            </div>
            <div className="hero-foot">
              <button type="button" className="plant-chip" onClick={p.onPlant}>
                <Plant stage={doneN} />
                <span>نبتتي: {PLANT_LABEL[Math.min(3, doneN)]}</span>
              </button>
              <button type="button" className="btn small" onClick={p.onCare}>
                ❤️ دلّل {comp.name}
              </button>
            </div>
          </section>

          {books.length === 0 && lessons.length === 0 ? (
            <section className="starter-card">
              <div className="row">
                <Icon name="sparkles" size={24} />
                <b style={{ fontSize: 18 }}>بلّش فوراً بلا مفتاح وبلا نت!</b>
              </div>
              <p style={{ margin: 0, fontWeight: 700, lineHeight: 1.6 }}>
                أضف «مغامرات التفكير الذكي» (٣ دروس جاهزة بالرياضيات والعلوم والعربي) أو أضف كتابك المدرسي.
              </p>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button type="button" className="btn yellow grow" onClick={p.onAddStarter}>
                  <Icon name="book" size={20} /> افتح الكتاب التجريبي
                </button>
                <button type="button" className="btn" onClick={p.onAddBook}>
                  <Icon name="plus" size={20} /> أضف كتابك
                </button>
              </div>
            </section>
          ) : next && !p.limitReached ? (
            <div className="continue">
              <button type="button" className="btn accent" onClick={() => p.onContinue(next.id, next.bookId)}>
                <span>
                  {doneN > 0 ? 'كمّل' : 'بلّش'}: {next.title}
                </span>
                <Icon name="fwd" size={24} sw={2.8} />
              </button>
            </div>
          ) : !p.limitReached ? (
            <div className="continue">
              <button type="button" className="btn yellow" onClick={p.onSnap}>
                <span>صوّر صفحة جديدة من كتابك</span>
                <Icon name="cam" size={24} sw={2.2} />
              </button>
            </div>
          ) : null}

          <section className="shelf-wrap" aria-label="رف الكتب" style={{ marginTop: 14 }}>
            <div className="shelf">
              {shelf.map((b, i, arr) => {
                const cover = progress.covers[b.id] ?? {}
                const color = cover.color ?? SUBJECT_COLOR[b.subject] ?? BOOK_COLORS[i % BOOK_COLORS.length]
                const full = b.count > 0 && b.done === b.count
                return (
                  <button
                    key={b.id || 'free'}
                    type="button"
                    className={`spine ${i === arr.length - 1 && arr.length > 3 ? 'lean' : ''}`}
                    style={{ height: 172 + Math.min(b.count, 6) * 6, background: color }}
                    onClick={() => p.onBook(b.id)}
                    aria-label={`كتاب ${b.title}، ${AR(b.done)} من ${AR(b.count)} دروس`}
                  >
                    <span className="band" style={{ top: 14 }} />
                    <span className="t">{b.title}</span>
                    <span className="dot">
                      {cover.sticker ? <Sticker id={cover.sticker} size={26} rot={0} /> : <Icon name={full ? 'check' : 'star'} size={16} sw={2.4} />}
                    </span>
                    <span className="band" style={{ bottom: 52 }} />
                  </button>
                )
              })}
              <button type="button" className="add-book" onClick={p.onAddBook} aria-label="إضافة كتاب">
                <Icon name="plus" size={24} sw={2.6} />
              </button>
            </div>
            <div className="plank" />
          </section>

          <div className="quick-row">
            <button type="button" className="btn" onClick={p.onSnap} disabled={p.limitReached}>
              <Icon name="cam" size={20} /> صوّر صفحة
            </button>
            <button type="button" className="btn" onClick={p.onAsk} disabled={p.limitReached}>
              <Icon name="search" size={20} /> اسأل {comp.name}
            </button>
          </div>
        </>
      )}

      {tab === 'practice' && (
        <>
          <div className="tab-head">
            <h2 className="display">تمارينك الذكية</h2>
            <p className="muted bold" style={{ margin: 0 }}>
              الغلط مو عقوبة — كل تمرين بيقوّيك أكتر!
            </p>
          </div>
          <div className="act-list">
            <button type="button" className="act-card" onClick={p.onFlash}>
              <span className="act-ico">
                <Icon name="flame" size={26} />
              </span>
              <span className="act-body">
                <b>تحدّي البرق ⚡ (٦٠ ثانية)</b>
                <small>جاوب بأسرع وقت واعمل كومبو متتالي لتحقّق رقم قياسي!</small>
              </span>
              {(progress.counts.flashBest ?? 0) > 0 && <span className="act-badge">{AR(progress.counts.flashBest)}</span>}
            </button>

            <button type="button" className="act-card" onClick={p.onReview}>
              <span className="act-ico pink">
                <Icon name="swap" size={26} />
              </span>
              <span className="act-body">
                <b>مراجعة اليوم</b>
                <small>{p.dueCount > 0 ? `عندك ${AR(p.dueCount)} أسئلة مستحقة للمراجعة` : 'ما في أسئلة مستحقة هلق — ذاكرتك ممتازة!'}</small>
              </span>
              {p.dueCount > 0 && <span className="act-badge">{AR(p.dueCount)}</span>}
            </button>

            <button type="button" className="act-card" onClick={p.onTeach} disabled={p.limitReached}>
              <span className="act-ico">
                <Icon name="bulb" size={26} />
              </span>
              <span className="act-body">
                <b>علّم {comp.name}</b>
                <small>اشرح درس بكلامك كأنك إنت الأستاذ، و{comp.name} بيقيّمك بلطف</small>
              </span>
            </button>

            <button type="button" className="act-card" onClick={p.onRead} disabled={p.limitReached}>
              <span className="act-ico sky">
                <Icon name="mic" size={26} />
              </span>
              <span className="act-body">
                <b>اقرا بصوتك</b>
                <small>سجّل قراءتك بصوت عالي لنسمع النطق ونصحّح الكلمات سوا</small>
              </span>
            </button>

            <button type="button" className="act-card" onClick={p.onGame}>
              <span className="act-ico lilac">
                <Icon name="cards" size={26} />
              </span>
              <span className="act-body">
                <b>لعبة البطاقات</b>
                <small>طابق السؤال بجوابو من دروسك بأسلوب ذاكرة سريع</small>
              </span>
            </button>

            <button type="button" className="act-card" onClick={p.onAsk} disabled={p.limitReached}>
              <span className="act-ico mint">
                <Icon name="search" size={26} />
              </span>
              <span className="act-body">
                <b>اسأل {comp.name}</b>
                <small>خطرلك سؤال بأي مادة؟ اسألو وبيرتّبلك شرح مع تلميحات</small>
              </span>
            </button>
          </div>
        </>
      )}

      {tab === 'rewards' && (
        <>
          <div className="tab-head">
            <h2 className="display">جوائزي وتقدّمي</h2>
            <p className="muted bold" style={{ margin: 0 }}>
              اجمع نجوم من دروس الكتب لتفتح رفقاء وثيمات وستيكرات جديدة.
            </p>
          </div>

          <section className="goal" aria-label="مستواك">
            <div className="row">
              <Icon name="trophy" size={22} sw={2} fill="#FFE36E" stroke="currentColor" />
              <b className="grow">
                المستوى {AR(lv.level)}: {lv.name}
              </b>
              <span className="bold">{AR(progress.stars)} نجمة</span>
            </div>
            <div className="meter">
              <div className="trk">
                <div className="fil" style={{ width: `${levelPct}%` }} />
              </div>
            </div>
            <span className="muted bold" style={{ fontSize: 14 }}>
              {nu ? `باقي ${AR(nu.left)} نجوم لتفتح ${nu.name}` : 'فتحت كل الرفقاء والأغراض المتاحة!'}
            </span>
          </section>

          {p.goal.target > 0 && (
            <section className="goal" aria-label="هدف الأسبوع">
              <div className="row">
                <Icon name="star" size={20} sw={2} fill="#FFE36E" stroke="currentColor" />
                <b className="grow">هدف الأسبوع</b>
                <span className="bold">
                  {AR(Math.min(p.goal.count, p.goal.target))} من {AR(p.goal.target)} دروس
                </span>
              </div>
              <div className="meter">
                <div className="trk">
                  <div className="fil" style={{ width: Math.min(100, Math.round((p.goal.count / p.goal.target) * 100)) + '%' }} />
                </div>
              </div>
              <span className="muted bold" style={{ fontSize: 14 }}>
                {p.goal.claimed ? 'حققت الهدف وربحت الكأس! 🎉' : 'الجايزة: ستيكر إنجاز. بيحسب دروس الكتب بس.'}
              </span>
            </section>
          )}

          <div className="act-list" style={{ marginTop: 4 }}>
            <button type="button" className="act-card" onClick={p.onMissions}>
              <span className="act-ico peach">
                <Icon name="sparkles" size={26} />
              </span>
              <span className="act-body">
                <b>مهمّاتي ومراحلي</b>
                <small>تحدّيات أسبوعية بتفتح شخصيات وثيمات وإكسسوارات مجاناً</small>
              </span>
            </button>

            <button type="button" className="act-card" onClick={p.onAlbum}>
              <span className="act-ico">
                <Icon name="album" size={26} />
              </span>
              <span className="act-body">
                <b>ألبوم الستيكرات</b>
                <small>جمعت {AR(progress.stickers.length)} من {AR(STICKER_TOTAL)} ستيكر</small>
              </span>
              <span className="act-badge">{AR(progress.stickers.length)}</span>
            </button>

            <button type="button" className="act-card" onClick={p.onCustomize}>
              <span className="act-ico mint">
                <Icon name="brush" size={26} />
              </span>
              <span className="act-body">
                <b>زيّن {comp.name} والثيم</b>
                <small>ثيمك الحالي: {skinName}</small>
              </span>
            </button>
          </div>
        </>
      )}

      <nav className="bnav" aria-label="تنقّل الطالب">
        <button
          type="button"
          className="bnav-item"
          aria-current={tab === 'desk' ? 'page' : undefined}
          onClick={() => {
            sfxTap()
            p.onTab('desk')
          }}
        >
          <Icon name="book" size={22} />
          <span>المكتب</span>
        </button>
        <button
          type="button"
          className="bnav-item"
          aria-current={tab === 'practice' ? 'page' : undefined}
          onClick={() => {
            sfxTap()
            p.onTab('practice')
          }}
        >
          {p.dueCount > 0 && <span className="bnav-badge">{AR(p.dueCount)}</span>}
          <Icon name="bulb" size={22} />
          <span>تدرّب</span>
        </button>
        <button
          type="button"
          className="bnav-item"
          aria-current={tab === 'rewards' ? 'page' : undefined}
          onClick={() => {
            sfxTap()
            p.onTab('rewards')
          }}
        >
          <Icon name="trophy" size={22} />
          <span>جوائزي</span>
        </button>
      </nav>
    </main>
  )
}
