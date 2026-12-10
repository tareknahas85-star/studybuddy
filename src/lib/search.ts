// بحث وتطبيع عربي ذكي لفهرس الكتب و«اسأل الكتاب»: بيطابق الكلمات حتى لو اختلفت الهمزة أو التاء المربوطة أو أل التعريف.

const STOP_WORDS = new Set([
  'شو',
  'كيف',
  'ليش',
  'وين',
  'متى',
  'مين',
  'هل',
  'ما',
  'هو',
  'هي',
  'في',
  'من',
  'على',
  'عن',
  'الى',
  'إلى',
  'هاد',
  'هاي',
  'درس',
  'كتاب',
])

export function normalizeArabic(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function stemToken(tok: string): string {
  for (const prefix of ['وال', 'بال', 'كال', 'فال', 'لل', 'ال']) {
    if (tok.startsWith(prefix) && tok.length - prefix.length >= 2) {
      return tok.slice(prefix.length)
    }
  }
  return tok
}

function queryTokens(query: string): string[] {
  const norm = normalizeArabic(query)
  if (norm === '') return []
  return norm.split(' ').filter((t) => t !== '')
}

export function matchesQuery(text: string, query: string): boolean {
  const tokens = queryTokens(query)
  if (tokens.length === 0) return true
  const hay = normalizeArabic(text)
  if (hay === '') return false
  const hayWords = hay.split(' ').map(stemToken)
  return tokens.every((tok) => {
    const stemmed = stemToken(tok)
    if (hay.includes(tok) || hay.includes(stemmed)) return true
    return hayWords.some((w) => w.includes(stemmed))
  })
}

export function rankBookPages<T extends { title: string; facts: string }>(
  question: string,
  pages: T[],
  limit = 12,
): T[] {
  if (pages.length === 0) return []
  const cap = Math.min(limit, pages.length)
  const normQ = normalizeArabic(question)
  const rawTokens = queryTokens(question).filter((t) => !STOP_WORDS.has(t))
  const tokens = rawTokens.length > 0 ? rawTokens : queryTokens(question)
  if (tokens.length === 0) return pages.slice(0, cap)

  const scored = pages.map((page, index) => {
    const titleNorm = normalizeArabic(page.title)
    const factsNorm = normalizeArabic(page.facts)
    const titleStems = new Set(titleNorm.split(' ').filter(Boolean).map(stemToken))
    const factStems = new Set(factsNorm.split(' ').filter(Boolean).map(stemToken))
    let score = 0
    if (normQ.length >= 3) {
      if (titleNorm.includes(normQ)) score += 5
      if (factsNorm.includes(normQ)) score += 5
    }
    for (const tok of tokens) {
      const stem = stemToken(tok)
      if (titleNorm.includes(tok) || titleNorm.includes(stem) || titleStems.has(stem)) score += 4
      if (factsNorm.includes(tok) || factsNorm.includes(stem) || factStems.has(stem)) score += 1.5
    }
    return { page, index, score }
  })

  const maxScore = scored.reduce((m, x) => Math.max(m, x.score), 0)
  if (maxScore === 0) return pages.slice(0, cap)

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index))
  return scored.slice(0, cap).map((x) => x.page)
}
