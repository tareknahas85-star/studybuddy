// محرّك «تحدّي البرق» وخريطة رحلة الكتاب: تجهيز أسئلة سريعة مخلوطة، وترتيب محطات الرحلة.
import { createStarterBundle } from './starter.ts'
import type { Lesson } from './store.ts'

export interface FlashQuestion {
  id: string
  q: string
  options: string[]
  answer: number
  subject: string
}

function shuffleWithOrder<T>(items: T[], rng: () => number): { items: T[]; order: number[] } {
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
 * يبني مجموعة أسئلة سريعة لتحدّي الـ ٦٠ ثانية من دروس الطالب،
 * وإذا ما عندو أسئلة كافية بيكمّلها من الكتاب التجريبي حتى يقدر يلعب فوراً.
 */
export function buildFlashDeck(lessons: Lesson[], rng: () => number = Math.random): FlashQuestion[] {
  const pool: FlashQuestion[] = []
  const seenQ = new Set<string>()

  const pushFrom = (list: Lesson[]) => {
    for (const l of list) {
      const items = [...l.quiz, ...(l.exam ?? [])]
      for (const item of items) {
        if (!item || typeof item.q !== 'string' || !Array.isArray(item.options) || item.options.length < 2) continue
        const q = item.q.trim()
        if (q === '' || seenQ.has(q)) continue
        const ans = Math.min(item.options.length - 1, Math.max(0, Math.floor(item.answer)))
        seenQ.add(q)
        pool.push({
          id: `${l.id}-${pool.length}`,
          q,
          options: item.options.slice(0, 4),
          answer: ans,
          subject: l.subject,
        })
      }
    }
  }

  pushFrom(lessons)
  if (pool.length < 4) pushFrom(createStarterBundle().lessons)

  const shuffledQs = shuffleWithOrder(pool, rng).items
  return shuffledQs.map((item) => {
    const optShuffled = shuffleWithOrder(item.options, rng)
    const newAns = optShuffled.order.indexOf(item.answer)
    return {
      ...item,
      options: optShuffled.items,
      answer: newAns >= 0 ? newAns : 0,
    }
  })
}

export interface MapNode {
  lesson: Lesson
  index: number
  status: 'done' | 'current' | 'locked'
}

/**
 * بيرتّب دروس الكتاب زمنياً من الأقدم للأحدث كمحطات على خريطة الرحلة:
 * المحطة الجاية بتضل مقفولة لحد ما ينجح الطالب باللي قبلها ١٠٠٪.
 */
export function computeMapNodes(lessons: Lesson[]): MapNode[] {
  if (lessons.length === 0) return []
  const ordered = lessons
    .map((lesson, idx) => ({ lesson, idx }))
    .sort((a, b) => (a.lesson.createdAt !== b.lesson.createdAt ? a.lesson.createdAt - b.lesson.createdAt : b.idx - a.idx))
    .map((x) => x.lesson)

  let foundCurrent = false
  return ordered.map((lesson, index) => {
    if (lesson.done) return { lesson, index, status: 'done' }
    if (!foundCurrent) {
      foundCurrent = true
      return { lesson, index, status: 'current' }
    }
    return { lesson, index, status: 'locked' }
  })
}
