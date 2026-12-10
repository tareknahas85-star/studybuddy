// عدّاد تقريبي لطلبات جيميني من هالتلفون (لليوم). الحد الفعلي للمفتاح بيتحدد من جوجل.
const KEY = 'sb.usage.v1'

export interface UsageStats {
  day: string
  count: number
  aiCount: number
  ttsCount: number
}

function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function getUsage(): UsageStats {
  const day = today()
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const p = JSON.parse(raw) as { day?: string; count?: number; aiCount?: number; ttsCount?: number }
      if (p.day === day) {
        const aiCount =
          typeof p.aiCount === 'number' ? p.aiCount : typeof p.count === 'number' ? p.count : 0
        const ttsCount = typeof p.ttsCount === 'number' ? p.ttsCount : 0
        return { day, count: aiCount + ttsCount, aiCount, ttsCount }
      }
    }
  } catch {
    // تخزين محجوب: العدّاد بيرجع صفر.
  }
  return { day, count: 0, aiCount: 0, ttsCount: 0 }
}

export function bumpUsage(kind: 'ai' | 'tts' = 'ai'): void {
  const u = getUsage()
  const aiCount = u.aiCount + (kind === 'ai' ? 1 : 0)
  const ttsCount = u.ttsCount + (kind === 'tts' ? 1 : 0)
  const next: UsageStats = {
    day: u.day,
    count: aiCount + ttsCount,
    aiCount,
    ttsCount,
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // ما في شي نعمله.
  }
}
