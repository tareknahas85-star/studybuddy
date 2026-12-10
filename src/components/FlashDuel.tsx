import { useEffect, useRef, useState } from 'react'
import { COMPS } from '../lib/companions.ts'
import { buildFlashDeck } from '../lib/flash.ts'
import type { FlashQuestion } from '../lib/flash.ts'
import { sfxCombo, sfxTap, sfxWin, sfxWrong } from '../lib/sfx.ts'
import type { Lesson, Progress, Student } from '../lib/store.ts'
import { AR, Companion, Confetti, Icon } from './ui.tsx'

const ROUND_SEC = 60

interface Props {
  student: Student
  progress: Progress
  lessons: Lesson[]
  onBack: () => void
  onFinishRound: (score: number, bestCombo: number) => void
}

/** تحدّي البرق: ٦٠ ثانية من الأسئلة السريعة والكومبو الحماسي بدون ملل. */
export default function FlashDuel({ student, progress, lessons, onBack, onFinishRound }: Props) {
  const comp = COMPS[student.comp]
  const prevBest = progress.counts.flashBest ?? 0
  const [stage, setStage] = useState<'ready' | 'play' | 'done'>('ready')
  const [deck, setDeck] = useState<FlashQuestion[]>(() => buildFlashDeck(lessons))
  const [idx, setIdx] = useState(0)
  const [secLeft, setSecLeft] = useState(ROUND_SEC)
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [bestCombo, setBestCombo] = useState(0)
  const [flashState, setFlashState] = useState<{ picked: number; ok: boolean } | null>(null)
  const reportedRef = useRef(false)
  const scoreRef = useRef(0)
  const comboRef = useRef(0)
  scoreRef.current = score
  comboRef.current = bestCombo

  useEffect(() => {
    if (stage !== 'play') return
    const timer = window.setInterval(() => {
      setSecLeft((s) => {
        if (s <= 1) {
          window.clearInterval(timer)
          setStage('done')
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [stage])

  useEffect(() => {
    if (stage === 'done' && !reportedRef.current) {
      reportedRef.current = true
      if (scoreRef.current >= 5) sfxWin()
      onFinishRound(scoreRef.current, comboRef.current)
    }
  }, [stage, onFinishRound])

  const start = () => {
    sfxTap()
    reportedRef.current = false
    setDeck(buildFlashDeck(lessons))
    setIdx(0)
    setSecLeft(ROUND_SEC)
    setScore(0)
    setCombo(0)
    setBestCombo(0)
    setFlashState(null)
    setStage('play')
  }

  const pick = (optIdx: number) => {
    if (stage !== 'play' || flashState !== null) return
    const q = deck[idx]
    const ok = optIdx === q.answer
    setFlashState({ picked: optIdx, ok })
    if (ok) {
      const nextCombo = combo + 1
      sfxCombo(nextCombo)
      setScore((s) => s + 1)
      setCombo(nextCombo)
      setBestCombo((b) => Math.max(b, nextCombo))
    } else {
      sfxWrong()
      setCombo(0)
    }
    window.setTimeout(
      () => {
        setFlashState(null)
        if (idx + 1 >= deck.length) {
          setDeck(buildFlashDeck(lessons))
          setIdx(0)
        } else {
          setIdx(idx + 1)
        }
      },
      ok ? 220 : 420,
    )
  }

  const isRecord = score > prevBest && score > 0
  const current = deck[idx]

  return (
    <main className="screen paper">
      <div className="book-head pad">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="رجوع للمكتب">
          <Icon name="back" size={22} sw={2.6} />
        </button>
        <div className="display grow" style={{ fontSize: 25 }}>
          تحدّي البرق ⚡
        </div>
      </div>

      {stage === 'ready' && (
        <div className="done-wrap">
          <Companion id={student.comp} acc={student.acc} size={120} mood="cheer" cls="bounce" />
          <h2 className="display">٦٠ ثانية نار!</h2>
          <p className="muted bold" style={{ maxWidth: 320, margin: 0, lineHeight: 1.7 }}>
            جاوب على أكبر عدد ممكن من الأسئلة السريعة قبل ما يخلص الوقت. كل إجابتين ورا بعض بيعملوا كومبو مع {comp.name}!
          </p>
          {prevBest > 0 && (
            <span className="exam-banner">
              <Icon name="trophy" size={18} /> أعلى رقم قياسي: {AR(prevBest)}
            </span>
          )}
          <button type="button" className="btn yellow" style={{ minWidth: 230 }} onClick={start}>
            انطلق! ⚡
          </button>
        </div>
      )}

      {stage === 'play' && current && (
        <div className="stack pad" style={{ paddingBottom: 24 }}>
          <div className="duel-hud">
            <span className="duel-timer">⏱️ {AR(secLeft)} ث</span>
            <span className="stars" style={{ marginInlineStart: 0 }}>
              ✅ {AR(score)}
            </span>
            {combo >= 2 && <span className="combo-pill">🔥 ×{AR(combo)}</span>}
          </div>
          <div className="meter">
            <div className="trk">
              <div className={`fil ${secLeft > 20 ? '' : secLeft > 10 ? 'mid' : 'low'}`} style={{ width: `${Math.round((secLeft / ROUND_SEC) * 100)}%` }} />
            </div>
          </div>
          <div className="say-row">
            <Companion id={student.comp} acc={student.acc} size={62} mood={combo >= 3 ? 'wow' : 'happy'} />
            <div className="bubble grow">{current.q}</div>
          </div>
          <div className="opts">
            {current.options.map((opt, i) => {
              let cls = ''
              if (flashState) {
                if (i === current.answer) cls = 'flash-ok'
                else if (i === flashState.picked && !flashState.ok) cls = 'flash-bad shake'
              }
              return (
                <button key={`${current.id}-${i}`} type="button" className={`opt ${cls}`} onClick={() => pick(i)}>
                  <span>{opt}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {stage === 'done' && (
        <div className="done-wrap">
          {(isRecord || score >= 5) && <Confetti />}
          <Companion id={student.comp} acc={student.acc} size={116} mood={score >= 5 ? 'cheer' : 'happy'} cls="bounce" />
          {isRecord && (
            <span className="exam-banner">
              <Icon name="trophy" size={18} /> رقم قياسي جديد!
            </span>
          )}
          <h2 className="display">{score >= 5 ? 'سرعة خارقة، بطل!' : 'جولة حلوة!'}</h2>
          <div className="kpis" style={{ width: '100%', maxWidth: 320 }}>
            <div className="kpi">
              <b>{AR(score)}</b>
              <span>إجابة صح</span>
            </div>
            <div className="kpi">
              <b>{AR(bestCombo)}</b>
              <span>أعلى كومبو</span>
            </div>
            <div className="kpi">
              <b>{AR(Math.max(prevBest, score))}</b>
              <span>القياسي</span>
            </div>
          </div>
          <p className="muted bold" style={{ margin: 0 }}>
            {score >= 5 ? 'انحسبتلك جولة برق ناجحة بمهمّة «بطل البرق» ⚡' : 'جيب ٥ إجابات صح عالأقل لتنحسب جولة بمهمّة «بطل البرق»!'}
          </p>
          <div className="row" style={{ width: '100%', maxWidth: 320 }}>
            <button type="button" className="btn yellow grow" onClick={start}>
              جولة تانية ⚡
            </button>
            <button type="button" className="btn grow" onClick={onBack}>
              المكتب
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
