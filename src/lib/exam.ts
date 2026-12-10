// محرّك امتحان الفهم النهائي: خلط الأسئلة والخيارات بكل محاولة، وبناء فحص بديل للدروس القديمة.
import type { ExamItem, Lesson } from './store.ts'

export interface ShuffledExamItem {
  q: string
  options: string[]
  answer: number
  focus: string
}

function shuffleWithIndex<T>(items: T[], rng: () => number): { items: T[]; order: number[] } {
  const order = items.map((_, i) => i)
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = order[i]
    order[i] = order[j]
    order[j] = tmp
  }
  return { items: order.map((idx) => items[idx]), order }
}

/**
 * بناء امتحان بديل للدروس القديمة اللي ما انحفظ معها exam جاهز،
 * بيحوّل أسئلة الدرس و"مين الغلطان؟" لفحص نهائي بـ ٤ خيارات.
 */
export function buildFallbackExam(lesson: Pick<Lesson, 'title' | 'steps' | 'quiz' | 'spot'>): ExamItem[] {
  const out: ExamItem[] = []
  for (const item of lesson.quiz) {
    if (!item || !Array.isArray(item.options) || item.options.length < 2) continue
    const options = [...item.options.slice(0, 4)]
    if (options.length === 3 && !options.includes('ولا وحدة من الإجابات السابقة')) {
      options.push('ولا وحدة من الإجابات السابقة')
    }
    const ans = Math.min(options.length - 1, Math.max(0, Math.floor(item.answer)))
    out.push({
      q: item.q,
      options,
      answer: ans,
      focus: `راجع خطوات شرح «${lesson.title}» وانتبه للفرق بين الخيارات.`,
    })
    if (out.length === 3) break
  }

  if (lesson.spot && Array.isArray(lesson.spot.lines) && lesson.spot.lines.length >= 3 && lesson.spot.bad >= 0 && lesson.spot.bad < 4) {
    out.push({
      q: 'أي خطوة من خطوات الحل التالية فيها غلطة لازم نصحّحها؟',
      options: lesson.spot.lines.slice(0, 4),
      answer: lesson.spot.bad,
      focus: `راجع خطوات حل المسألة بـ«${lesson.title}» خطوة بخطوة.`,
    })
  }

  return out
}

/**
 * بيجهّز نسخة جديدة من الامتحان بخلط ترتيب الأسئلة وترتيب الخيارات جوّا كل سؤال،
 * عشان الطفل ما يحفظ مكان الجواب الصح إذا عاد الامتحان بعد الرسوب.
 */
export function prepareExamRun(
  lesson: Pick<Lesson, 'title' | 'steps' | 'quiz' | 'spot' | 'exam'>,
  rng: () => number = Math.random,
): ShuffledExamItem[] {
  const source = Array.isArray(lesson.exam) && lesson.exam.length >= 2 ? lesson.exam : buildFallbackExam(lesson)
  const valid = source.filter(
    (item) =>
      item &&
      typeof item.q === 'string' &&
      item.q.trim() !== '' &&
      Array.isArray(item.options) &&
      item.options.length >= 2 &&
      Number.isFinite(item.answer) &&
      item.answer >= 0 &&
      item.answer < item.options.length,
  )

  const qShuffled = shuffleWithIndex(valid, rng).items
  return qShuffled.map((item) => {
    const optShuffled = shuffleWithIndex(item.options, rng)
    const newAnswer = optShuffled.order.indexOf(item.answer)
    return {
      q: item.q,
      options: optShuffled.items,
      answer: newAnswer >= 0 ? newAnswer : 0,
      focus: item.focus || `راجع شرح درس «${lesson.title}».`,
    }
  })
}
