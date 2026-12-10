import { useState } from 'react'
import { COMPS } from '../lib/companions.ts'
import type { CompMood } from '../lib/companions.ts'
import { SKINS } from '../lib/rewards.ts'
import { sfxCheer, sfxTap } from '../lib/sfx.ts'
import { todayKey } from '../lib/store.ts'
import type { Progress, Student } from '../lib/store.ts'
import { AR, Companion, Icon, Sheet } from './ui.tsx'

interface PetState {
  day: string
  hearts: number
  fed: string[]
}

const TREATS = [
  { id: 'apple', icon: '🍎', name: 'تفاحة طازجة', needStars: 0, reply: 'يمّي! التفاحة عطتني طاقة رهيبة للدراسة!' },
  { id: 'juice', icon: '🧃', name: 'عصير فواكه', needStars: 4, reply: 'منعش كتير! يلا نحل سؤال تاني سوا.' },
  { id: 'ice', icon: '🍦', name: 'بوظة باردة', needStars: 10, reply: 'أطيب بوظة! إنت رفيق خطير بالدراسة.' },
  { id: 'pizza', icon: '🍕', name: 'قطعة بيتزا', needStars: 20, reply: 'البيتزا بتفكّرني بدرس الكسور! شبعان ومبسوط.' },
  { id: 'cake', icon: '🧁', name: 'كاتو الاحتفال', needStars: 40, reply: 'احتفال ملكي! جاهز نكسر كل الأرقام القياسية.' },
] as const

function loadPet(id: string): PetState {
  const day = todayKey()
  try {
    const raw = localStorage.getItem(`sb.pet.v1.${id}`)
    if (raw) {
      const p = JSON.parse(raw) as Partial<PetState>
      if (p.day === day) {
        return {
          day,
          hearts: typeof p.hearts === 'number' ? Math.min(5, Math.max(1, p.hearts)) : 2,
          fed: Array.isArray(p.fed) ? p.fed.filter((x): x is string => typeof x === 'string') : [],
        }
      }
    }
  } catch {
    // تجاهل إذا التخزين محجوب.
  }
  return { day, hearts: 2, fed: [] }
}

function savePet(id: string, st: PetState): void {
  try {
    localStorage.setItem(`sb.pet.v1.${id}`, JSON.stringify(st))
  } catch {
    // ما في شي نعمله.
  }
}

function outfitLines(student: Student, compName: string): string[] {
  const lines = [`أهلين ${student.name}! كل ما بتدرس وبنلعب سوا، حماسي بيزيد أكتر!`]
  if (student.acc.crown) lines.push('التاج عراسي مخلّيني حس حالي ملك الدروس اليوم!')
  if (student.acc.glasses) lines.push('النضارة عاطيتني هيبة أستاذ كبير — جاهزين للأسئلة الصعبة!')
  if (student.acc.headphones) lines.push('السماعات جاهزة لنسمع الشرح والبودكاست بأحلى صوت!')
  if (student.acc.scarf) lines.push('الشال دافي كتير — حتى بالشتا رح نضل نشيطين!')
  if (student.skin === 'space') lines.push(`الدراسة بكوكب الفضا مع ${compName} إلها متعة تانية!`)
  else if (student.skin === 'ocean') lines.push('صوت الموج والبحر مريّح أعصابنا وعم يخلّينا نركّز.')
  else if (student.skin === 'sweets') lines.push('ثيم الحلويات فتح شهيتي عالألغاز الصعبة!')
  else if (student.skin === 'forest') lines.push('هوا الغابة النقي بيخلّي الأفكار تلمع بسرعة.')
  return lines
}

/** ركن الرفيق التفاعلي: دلّل رفيقك وطعميه من غير ما تنقص نجومك أبداً. */
export default function CompanionCare({
  student,
  progress,
  onCustomize,
  onClose,
}: {
  student: Student
  progress: Progress
  onCustomize: () => void
  onClose: () => void
}) {
  const comp = COMPS[student.comp]
  const [pet, setPet] = useState<PetState>(() => loadPet(student.id))
  const [mood, setMood] = useState<CompMood>('happy')
  const [popKey, setPopKey] = useState(0)
  const [lineIdx, setLineIdx] = useState(0)
  const [customLine, setCustomLine] = useState('')
  const lines = outfitLines(student, comp.name)
  const skinName = SKINS.find((k) => k.id === student.skin)?.n ?? 'دفتر المدرسة'

  const tickle = () => {
    sfxCheer()
    setMood('cheer')
    setPopKey((k) => k + 1)
    setCustomLine('')
    setLineIdx((i) => (i + 1) % lines.length)
    const next: PetState = { ...pet, hearts: Math.min(5, pet.hearts + 1) }
    setPet(next)
    savePet(student.id, next)
  }

  const feed = (t: (typeof TREATS)[number]) => {
    sfxCheer()
    setMood('wow')
    setPopKey((k) => k + 1)
    setCustomLine(t.reply)
    const fed = pet.fed.includes(t.id) ? pet.fed : [...pet.fed, t.id]
    const next: PetState = { ...pet, hearts: Math.min(5, pet.hearts + 1), fed }
    setPet(next)
    savePet(student.id, next)
  }

  return (
    <Sheet onClose={onClose} label={`ركن ${comp.name}`}>
      <div className="row">
        <h2 className="display grow">ركن {comp.name}</h2>
        <span className="chip good">{skinName}</span>
      </div>

      <div className="care-stage">
        {popKey > 0 && (
          <div className="float-hearts" key={popKey} aria-hidden="true">
            <span>❤️</span>
            <span>✨</span>
            <span>💛</span>
          </div>
        )}
        <button type="button" className="buddy-spot" onClick={tickle} aria-label={`سلّم على ${comp.name}`}>
          <Companion id={student.comp} acc={student.acc} size={132} mood={mood} cls={popKey > 0 ? 'bounce' : 'idle'} />
        </button>
        <div className="hearts-row" aria-label={`حماس ${comp.name}: ${AR(pet.hearts)} من ٥`}>
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} style={{ opacity: i < pet.hearts ? 1 : 0.25, fontSize: 22 }}>
              ❤️
            </span>
          ))}
        </div>
        <div className="bubble" style={{ width: '100%', textAlign: 'center' }}>
          {customLine || lines[lineIdx]}
        </div>
        <span className="muted" style={{ fontSize: 13, fontWeight: 700 }}>
          اضغط على {comp.name} لتسلّم عليه!
        </span>
      </div>

      <div className="field">
        ضيافة {comp.name} (نجومك ما بتنقص!)
        <div className="treat-grid">
          {TREATS.map((t) => {
            const locked = progress.stars < t.needStars
            const given = pet.fed.includes(t.id)
            return (
              <button
                key={t.id}
                type="button"
                className="treat-btn"
                disabled={locked}
                aria-pressed={given}
                onClick={() => feed(t)}
              >
                <span style={{ fontSize: 24 }}>{t.icon}</span>
                <b>{t.name}</b>
                {locked && (
                  <small className="muted">
                    <Icon name="lock" size={12} /> {AR(t.needStars)} ⭐
                  </small>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="row">
        <button
          type="button"
          className="btn mint grow"
          onClick={() => {
            sfxTap()
            onCustomize()
          }}
        >
          <Icon name="brush" size={20} /> زيّن اللبس والثيم
        </button>
        <button type="button" className="btn yellow" onClick={onClose}>
          تمام
        </button>
      </div>
    </Sheet>
  )
}
