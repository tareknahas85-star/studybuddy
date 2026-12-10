// الذكاء الاصطناعي: كل طلب بينطلق من جهاز الطفل لمفتاح ولي الأمر مباشرة —
// ما في سيرفر بيشوف الصور، ولا مفتاح مشترك بين الناس.
import { bumpUsage } from './usage.ts'
import type { ExamItem, Lesson, QuizItem, Spot, Student, Memory } from './store.ts'
import { learningStyle, memoryBrief, subjectReads } from './store.ts'
import { COMPS } from './companions.ts'

/** اللي بيحتاجو جيميني من الطالب: الصف، الاسم، والرفيق اللي بيحكي معو. */
type Settings = Pick<Student, 'grade' | 'comp' | 'name'>

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta'

/**
 * أسماء الموديلات المجانية عند جوجل بتتغيّر كل فترة:
 * منحفظ آخر موديل اشتغل بنجاح لمدة ٧ أيام بـ localStorage عشان ما نضيّع محاولات بأول الجلسة.
 */
const DEFAULT_MODELS = [
  'gemini-2.5-flash',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
]
const MODEL_CACHE_KEY = 'sb.model.v1'
const MODEL_TTL_MS = 7 * 86400000
let activeModel = ''
/** صار true إذا الموديل ما قبل إيقاف التفكير، فبنرجع للوضع العادي لباقي الجلسة. */
let noThink = false

function readCachedModel(): string {
  if (activeModel !== '') return activeModel
  try {
    const raw = localStorage.getItem(MODEL_CACHE_KEY)
    if (!raw) return ''
    const parsed = JSON.parse(raw) as { model?: string; ts?: number }
    if (typeof parsed.model === 'string' && parsed.model !== '' && typeof parsed.ts === 'number' && Date.now() - parsed.ts < MODEL_TTL_MS) {
      activeModel = parsed.model
      return parsed.model
    }
  } catch {
    // تخزين محجوب: منكمّل بالترتيب الافتراضي.
  }
  return ''
}

function rememberModel(model: string): void {
  activeModel = model
  try {
    localStorage.setItem(MODEL_CACHE_KEY, JSON.stringify({ model, ts: Date.now() }))
  } catch {
    // ما في شي نعمله.
  }
}

function candidateModels(): string[] {
  const cached = readCachedModel()
  if (cached === '') return [...DEFAULT_MODELS]
  return [cached, ...DEFAULT_MODELS.filter((m) => m !== cached)]
}

export interface LessonDraft {
  title: string
  subject: string
  summary: string
  steps: string[]
  hints: string[]
  quiz: QuizItem[]
  spot?: Spot
  exam: ExamItem[]
  videoQuery: string
}

export interface PageResult {
  bookTitle: string
  subject: string
  lessons: LessonDraft[]
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const NO_KEY = 'ما في مفتاح محفوظ. ولي الأمر بيحطه من قسم الأهل ← النظام والنسخ.'
const BAD_KEY = 'المفتاح ما انقبل. انسخه كامل من Google AI Studio واحفظه من قسم الأهل.'
const RESTRICTED = 'المفتاح موجود بس مو مسموح له يستعمل Gemini API. جرّب مفتاح جديد من مشروع تاني.'
const COUNTRY = 'النسخة المجانية من جيميني مو متاحة لبلد/مشروع هالمفتاح. جرّب مفتاح من مشروع جديد.'
const NO_NET = 'ما في اتصال بالإنترنت. جرّب كمان شوي.'
const TIMEOUT = 'تأخّرنا شوي بالتفكير. جرّب مرة تانية.'
const BUSY = 'مشغولين شوي هلق. جرّب كمان مرة.'
const NO_MODEL = 'ما لقينا موديل جيميني شغّال لهالمفتاح هلق. جرّب كمان شوي أو نزّل آخر نسخة من التطبيق.'
const LOW_QUOTA = 'خلص عدد الطلبات المسموح اليوم. جرّب بكرا 🌙'
const RATE_LIMIT = 'طلبات كتير بوقت قصير. استنّى دقيقة وجرّب.'

function persona(settings: Settings, memory: Memory): string {
  const p = COMPS[settings.comp] ?? COMPS.buddy
  const fem = p.gender === 'f'
  const brief = memoryBrief(memory)
  return [
    fem
      ? `أنتِ "${p.name}"، رفيقة دراسة عربية للصغار من بلاد الشام.`
      : `أنتَ "${p.name}"، رفيق دراسة عربي للصغار من بلاد الشام.`,
    fem
      ? 'احكي بالعربي العامّي الشامي: حنونة، دافية، مرحة، وخفيفة — متل أخت كبيرة بتحب تساعد.'
      : 'احكي بالعربي العامّي الشامي: حنون، دافي، مرح، وخفيف — متل أخ كبير بيحب يساعد.',
    'خاطب الطالب بصيغة محايدة (المذكر المحايد): "جرّب"، "شوف"، "خليك معي"، "برافو".',
    `ممنوع صيغة المؤنث للطفل (لا "جرّبي" ولا "خليكي") — ${p.name} ${fem ? 'هي الوحيدة المؤنثة' : 'هو الوحيد المذكر'} بالحوار.`,
    `طبعك: ${p.trait}.`,
    'ممنوع الأسلوب الرسمي الجاف، وممنوع الدروس الطويلة: جمل قصيرة، كل خطوة فكرة وحدة.',
    'سقراطي دائمًا: لمّحي وادّي المفتاح، وما تعطي الجواب النهائي بالشرح — الطفل بيوصل للجواب بأسئلة الخيارات.',
    'راعي عمره ومستواه: ' + (settings.grade || 'ابتدائي') + '. بلا رموز ماركداون (لا * ولا # ولا -).',
    `لا تذكري إنك ذكاء اصطناعي ولا جيميني ولا أي شركة. ${fem ? 'أنتِ' : 'أنتَ'} ${p.name} وبس.`,
    brief ? `ذاكرة الطفل: ${brief}` : '',
  ]
    .filter((line) => line !== '')
    .join('\n')
}

const LESSON_RULES =
  'لكل سؤال اختيار: حط بـ"errs" نوع الغلط بكلمتين أو تلاتة (مثلاً "خلط بين البسط والمقام") لكل خيار غلط، وفاضي للخيار الصح. ' +
  'وإذا الدرس منو حل مسألة (رياضيات أو قواعد)، حط "spot": حل من ٣ لـ ٥ خطوات فيه خطوة وحدة فيها غلطة والطفل بيمسكها ("bad" هو رقم الخطوة الغلط من صفر). وإذا ما بيناسب الدرس خلّي "spot" بـ null. ' +
  'وكمان حط "exam": ٣ أسئلة فحص نهائي صعبة ومختلفة عن أسئلة التدريب quiz، بتفحص الفهم العميق والتطبيق والاستنتاج الحقيقي، ولكل سؤال ٤ خيارات متقاربة ومحيّرة، و"focus" جملة قصيرة بتوجّه الطالب أي فكرة بالشرح يراجع إذا غلط بدون ما تكشف الجواب الصح.'

const DRAFT_SHAPE =
  '{"title":"عنوان قصير","subject":"رياضيات","summary":"جملة وحدة عن شو الدرس",' +
  '"steps":["خطوة شرح 1","خطوة 2","خطوة 3"],' +
  '"hints":["تلميح 1","تلميح 2","تلميح 3"],' +
  '"quiz":[{"q":"سؤال بالخيارات","options":["خيار 1","خيار 2","خيار 3"],"answer":0,"why":"ليش هاد الجواب صح","errs":["","نوع الغلط لو اختار الخيار 2","نوع الغلط لو اختار الخيار 3"]}],' +
  '"spot":{"q":"حليت المسألة بس عملت غلطة! دلّني عليها","lines":["خطوة صح","خطوة صح","خطوة فيها غلطة"],"bad":2,"why":"وين الغلط وكيف بيتصلّح"},' +
  '"exam":[{"q":"سؤال فحص تطبيقي صعب","options":["خيار 1","خيار 2","خيار 3","خيار 4"],"answer":0,"focus":"راجع فكرة الفرق بين ... بالشرح"}],' +
  '"videoQuery":"عبارة بحث قصيرة ليوتيوب"}'

interface ApiFailure {
  status: number
  code: string
  message: string
}

async function failure(res: Response): Promise<ApiFailure> {
  const body: unknown = await res.json().catch(() => null)
  const err = (body as { error?: { status?: string; message?: string } } | null)?.error
  return {
    status: res.status,
    code: typeof err?.status === 'string' ? err.status : '',
    message: typeof err?.message === 'string' ? err.message : '',
  }
}

/** بيحوّل رد جوجل لرسالة عربية مفهومة، ومعها كود الخطأ حتى ينعرف السبب. */
function explain(f: ApiFailure): string {
  const msg = f.message.toLowerCase()
  const code = f.code !== '' ? f.code : `HTTP ${f.status}`
  if (f.status === 400) {
    if (msg.includes('api key') || msg.includes('api_key') || msg.includes('credential')) return BAD_KEY
    if (msg.includes('country') || msg.includes('location') || msg.includes('not available')) return COUNTRY
    const detail = f.message.length > 120 ? `${f.message.slice(0, 120)}…` : f.message
    return `جوجل ما قبلت الطلب (${code}).${detail ? ` ${detail}` : ''}`
  }
  if (f.status === 401) return BAD_KEY
  if (f.status === 403) return RESTRICTED
  if (f.status === 404) return NO_MODEL
  if (f.status === 429) {
    if (msg.includes('per day') || msg.includes('daily') || msg.includes('perday')) return LOW_QUOTA
    return RATE_LIMIT
  }
  if (f.status >= 500) return `${BUSY} (كود ${f.status})`
  return `${BUSY} (كود ${f.status})`
}

async function postGenerate(
  key: string,
  model: string,
  parts: unknown[],
  temperature: number,
  thinkOff = false,
): Promise<{ ok: true; res: Response } | { ok: false; error: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60000)
  try {
    bumpUsage('ai')
    const res = await fetch(`${API_ROOT}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature,
          // بلا تفكير طويل: الدروس بتجي أسرع بكتير. إذا الموديل ما بيقبل بنرجع للوضع العادي.
          ...(thinkOff ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      }),
      signal: controller.signal,
    })
    return { ok: true, res }
  } catch {
    return { ok: false, error: controller.signal.aborted ? TIMEOUT : NO_NET }
  } finally {
    clearTimeout(timer)
  }
}

async function callJson(apiKey: string, parts: unknown[], temperature: number): Promise<Result<Record<string, unknown>>> {
  const key = apiKey.trim()
  if (key === '') return { ok: false, error: NO_KEY }

  const models = candidateModels()
  let last: ApiFailure | null = null
  for (let idx = 0; idx < models.length; idx += 1) {
    const model = models[idx]
    const sent = await postGenerate(key, model, parts, temperature, !noThink)
    if (!sent.ok) return { ok: false, error: sent.error }
    if (sent.res.ok) {
      rememberModel(model)
      return parseJson(sent.res)
    }
    const f = await failure(sent.res)
    last = f
    if (f.status === 400 && !noThink && /think|budget/i.test(f.message)) {
      noThink = true
      idx -= 1
      continue
    }
    // موديل مسكّر، تحت ضغط، أو خلصت حصته؟ جرّب اللي بعده — كل موديل إله حصة مستقلة.
    // خطأ مفتاح أو طلب غلط ما بينفع معه موديل تاني، فبيرجع فورًا.
    if (f.status === 404 || f.status === 429 || f.status >= 500) continue
    return { ok: false, error: explain(f) }
  }
  return { ok: false, error: last ? explain(last) : NO_MODEL }
}

export function cleanJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
  // ساعات الموديل بيحط جملة قبل الـJSON أو بعدها، أو بيلفّه بكود بلوك بالنص — فمنقتطع الأقواس.
  let parsed = asObject(cleaned)
  if (!parsed) {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start !== -1 && end > start) parsed = asObject(cleaned.slice(start, end + 1))
  }
  return parsed
}

async function parseJson(res: Response): Promise<Result<Record<string, unknown>>> {
  const raw: unknown = await res.json().catch(() => null)
  const responseParts = (
    raw as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> } | null
  )?.candidates?.[0]?.content?.parts
  const all = Array.isArray(responseParts) ? responseParts : []
  // أجزاء "التفكير" مو جزء من الجواب، فما منخلطها مع الـJSON.
  const answer = all.filter((p) => p.thought !== true).map((p) => p.text ?? '').join('')
  const text = answer.trim() !== '' ? answer : all.map((p) => p.text ?? '').join('')
  if (text.trim() === '') return { ok: false, error: 'ما فهمنا الرد. جرّب مرة تانية.' }

  const parsed = cleanJsonObject(text)
  if (!parsed) return { ok: false, error: 'ما فهمنا الرد. جرّب صيغة أوضح.' }
  return { ok: true, data: parsed }
}

function asObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

/**
 * فحص مفتاح ولي الأمر: بيتأكد إن المفتاح مقبول، إن في موديل مجاني متاح،
 * وإن التوليد بيشتغل فعلًا — وبيرجّع اسم الموديل الشغّال.
 */
export async function checkKey(apiKey: string): Promise<Result<string>> {
  const key = apiKey.trim()
  if (key === '') return { ok: false, error: NO_KEY }

  let listed: Response
  try {
    listed = await fetch(`${API_ROOT}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } })
  } catch {
    return { ok: false, error: NO_NET }
  }
  if (!listed.ok) return { ok: false, error: explain(await failure(listed)) }

  const raw: unknown = await listed.json().catch(() => null)
  const models = (raw as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> } | null)?.models ?? []
  const usable = new Set(
    models
      .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => (m.name ?? '').replace(/^models\//, '')),
  )
  const preferred = candidateModels()
  const model = preferred.find((m) => usable.has(m)) ?? [...usable][0] ?? ''
  if (model === '') {
    return { ok: false, error: 'المفتاح مقبول بس ما في موديل توليد متاح لهالمشروع. جرّب مفتاح جديد من Google AI Studio.' }
  }

  const candidates = preferred.filter((m) => usable.has(m))
  let lastError = ''
  for (const candidate of candidates.length > 0 ? candidates : [model]) {
    const test = await postGenerate(key, candidate, [{ text: 'رجّع {"ok":true} وبس.' }], 0)
    if (!test.ok) return { ok: false, error: test.error }
    if (test.res.ok) {
      rememberModel(candidate)
      return { ok: true, data: candidate }
    }
    const f = await failure(test.res)
    lastError = explain(f)
    if (f.status === 404 || f.status === 429 || f.status >= 500) continue
    return { ok: false, error: lastError }
  }
  return { ok: false, error: lastError || NO_MODEL }
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

function strList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((v): v is string => typeof v === 'string' && v.trim() !== '').map((v) => v.trim()).slice(0, limit)
}

function toQuiz(value: unknown): QuizItem[] {
  if (!Array.isArray(value)) return []
  const out: QuizItem[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const q = str(item.q)
    const options = strList(item.options, 4)
    if (q === '' || options.length < 2) continue
    const rawAnswer = typeof item.answer === 'number' ? item.answer : Number(item.answer)
    const answer = Number.isFinite(rawAnswer) ? Math.min(options.length - 1, Math.max(0, Math.floor(rawAnswer))) : 0
    const errs = Array.isArray(item.errs)
      ? item.errs.map((e) => (typeof e === 'string' ? e.trim() : '')).slice(0, options.length)
      : []
    out.push({ q, options, answer, why: str(item.why, 'فكّر بالخطوات اللي شرحناها سوا.'), errs })
    if (out.length === 4) break
  }
  return out
}

function toSpot(value: unknown): Spot | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const lines = strList(raw.lines, 5)
  const bad = typeof raw.bad === 'number' ? Math.floor(raw.bad) : Number(raw.bad)
  if (lines.length < 3 || !Number.isFinite(bad) || bad < 0 || bad >= lines.length) return undefined
  return { q: str(raw.q, 'حليت المسألة بس عملت غلطة! دلّني عليها:'), lines, bad, why: str(raw.why, 'شوف الخطوة اللي علّمنا عليها وجرّب تصلّحها.') }
}

function toExam(value: unknown, fallbackFocus = 'راجع خطوات الشرح منيح.'): ExamItem[] {
  if (!Array.isArray(value)) return []
  const out: ExamItem[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const q = str(item.q)
    const options = strList(item.options, 4)
    if (q === '' || options.length < 3) continue
    const rawAnswer = typeof item.answer === 'number' ? item.answer : Number(item.answer)
    const answer = Number.isFinite(rawAnswer) ? Math.min(options.length - 1, Math.max(0, Math.floor(rawAnswer))) : 0
    out.push({ q, options, answer, focus: str(item.focus, fallbackFocus) })
    if (out.length === 4) break
  }
  return out
}

export function parseLessonDraft(value: unknown, fallbackTitle: string, fallbackSubject: string): LessonDraft | null {
  return toDraft(value, fallbackTitle, fallbackSubject)
}

function toDraft(value: unknown, fallbackTitle: string, fallbackSubject: string): LessonDraft | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const steps = strList(raw.steps, 8)
  if (steps.length === 0) return null
  const subject = str(raw.subject, fallbackSubject)
  const title = str(raw.title, fallbackTitle)
  return {
    title,
    subject,
    summary: str(raw.summary),
    steps,
    hints: strList(raw.hints, 5),
    quiz: toQuiz(raw.quiz),
    spot: toSpot(raw.spot),
    exam: toExam(raw.exam, `راجع خطوات شرح «${title}».`),
    videoQuery: str(raw.videoQuery, `${subject} ${title}`),
  }
}

/** توليد أسئلة امتحان صعبة لدروس محفوظة مسبقاً ما كان فيها exam. */
export async function generateLessonExam(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  lesson: Pick<Lesson, 'title' | 'subject' | 'summary' | 'steps'>
}): Promise<Result<ExamItem[]>> {
  const { apiKey, settings, memory, lesson } = input
  const facts = [lesson.summary, ...lesson.steps].filter((x) => x !== '').join(' | ')
  const prompt = [
    persona(settings, memory),
    `اكتب ٣ أسئلة امتحان نهائي صعبة (اختيار من ٤ خيارات متقاربة) لدرس "${lesson.title}" (${lesson.subject}).`,
    `محتوى الدرس: ${facts}`,
    'الأسئلة لازم تفحص الفهم العميق والتطبيق والاستنتاج، مو حفظ كلام وبس. ولكل سؤال حط "focus" جملة توجيهية بتدل الطالب أي فكرة يراجع بالشرح لو غلط بدون كشف الجواب.',
    'رجّع JSON فقط: {"exam":[{"q":"...","options":["...","...","...","..."],"answer":0,"focus":"..."}]}',
  ].join('\n')
  const res = await callJson(apiKey, [{ text: prompt }], 0.45)
  if (!res.ok) return res
  const exam = toExam(res.data.exam, `راجع خطوات شرح «${lesson.title}».`)
  if (exam.length < 2) return { ok: false, error: 'ما قدرنا نولّد الامتحان هلق.' }
  return { ok: true, data: exam }
}

/** سؤال حر من شريط البحث: شرح + تلميحات + أسئلة خيارات. */
export async function askMila(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  question: string
  bookTitle?: string
}): Promise<Result<LessonDraft>> {
  const { apiKey, settings, memory, question, bookTitle } = input
  const prompt = [
    persona(settings, memory),
    bookTitle ? `الطفل فاتح كتاب: "${bookTitle}". خلّي الشرح مناسب لهالكتاب إذا السؤال إله علاقة.` : '',
    `سؤال الطفل: "${question}"`,
    'اشرح بشكل مبسّط وممتع، بخطوات قصيرة متسلسلة (٢ إلى ٥ خطوات)، وخلي التلميحات تساعدو يفكّر مش تعطيه الجواب.',
    'الأخير: حط ٢ إلى ٣ أسئلة اختيار من متعدد (٣ خيارات) يحلّها الطفل ليتأكد إنه فهم، ولكل سؤال جواب صح وسبب قصير.',
    LESSON_RULES,
    'رجّع JSON فقط بهالشكل:',
    DRAFT_SHAPE,
  ]
    .filter((line) => line !== '')
    .join('\n')

  const res = await callJson(apiKey, [{ text: prompt }], 0.55)
  if (!res.ok) return res
  const draft = toDraft(res.data, question.slice(0, 60), 'درس')
  if (!draft) return { ok: false, error: 'ما قدرنا نرتّب الشرح. جرّب تكتب السؤال بشكل تاني.' }
  return { ok: true, data: draft }
}

function dataUrlPart(dataUrl: string): { inlineData: { mimeType: string; data: string } } {
  const comma = dataUrl.indexOf(',')
  const header = comma === -1 ? '' : dataUrl.slice(0, comma)
  const base64 = comma === -1 ? dataUrl : dataUrl.slice(comma + 1)
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'image/jpeg'
  return { inlineData: { mimeType: mime, data: base64 } }
}

/**
 * صفحة مصوّرة أو أكتر (كتاب، دفتر، سبورة): جيميني بيقرا كل شي فيها،
 * بيرتّب الدروس الموجودة، وكل درس بيصير بطاقة محفوظة على الجهاز مع الصور.
 */
export async function analyzePage(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  imageDataUrl?: string
  images?: string[]
  bookTitle?: string
}): Promise<Result<PageResult>> {
  const { apiKey, settings, memory, imageDataUrl, images, bookTitle } = input
  const list = (images && images.length > 0 ? images : imageDataUrl ? [imageDataUrl] : []).slice(0, 3)
  if (list.length === 0) return { ok: false, error: 'صوّر صفحة وحدة على الأقل.' }

  const prompt = [
    persona(settings, memory),
    list.length > 1
      ? `معك ${list.length} صور لصفحات متتالية من نفس الدرس (كتاب أو دفتر أو سبورة). اربطهم سوا بدرس واحد متكامل أو دروس مرتّبة.`
      : 'الصورة ممكن تكون صفحة كتاب، أو صفحة دفتر بخط اليد، أو صورة سبورة.',
    'اقرا كل شي بالصور بتركيز: العنوان، النص، الأرقام، التمارين، والملاحظات المكتوبة.',
    'رتّب اللي بالصور لدروس: إذا الصفحات لدرس واحد رجّع درس واحد، وإذا فيها أكتر رجّع كل الدروس (٣ كحد أقصى).',
    'كل درس: عنوان قصير، ملخص بجملة، شرح بخطوات (٢ إلى ٥)، تلميحات (٢ إلى ٣)، و٢ إلى ٣ أسئلة خيارات (٣ خيارات) مع الجواب الصح والسبب.',
    'إذا الصور مو واضحة أو ما فيها درس، رجّع "lessons": [] و"note" بجملة بسيطة للطفل.',
    LESSON_RULES,
    bookTitle ? `هاي الصفحة من كتاب اسمه: "${bookTitle}".` : '',
    'رجّع JSON فقط بهالشكل:',
    '{"bookTitle":"اسم الكتاب إذا ظهر","subject":"المادة","note":"","lessons":[' + DRAFT_SHAPE + ']}',
  ]
    .filter((line) => line !== '')
    .join('\n')

  const res = await callJson(apiKey, [{ text: prompt }, ...list.map(dataUrlPart)], 0.4)
  if (!res.ok) return res

  const rawLessons = Array.isArray(res.data.lessons) ? res.data.lessons : []
  const lessons: LessonDraft[] = []
  for (const raw of rawLessons) {
    const draft = toDraft(raw, 'درس من الصورة', str(res.data.subject, bookTitle ?? 'درس'))
    if (draft) lessons.push(draft)
    if (lessons.length === 3) break
  }
  if (lessons.length === 0) {
    return { ok: false, error: str(res.data.note, 'ما لقينا درس واضح بالصورة. جرّب صورة أقرب وأوضح.') }
  }
  return {
    ok: true,
    data: {
      bookTitle: str(res.data.bookTitle, bookTitle ?? ''),
      subject: str(res.data.subject, lessons[0].subject),
      lessons,
    },
  }
}

/** ملاحظة الشخصية لولي الأمر عن طريقة تعلّم الطفل — بتتولّد بس لما يطلبها. */
export async function learningInsight(input: {
  apiKey: string
  settings: Settings
  memory: Memory
}): Promise<Result<string>> {
  const { apiKey, settings, memory } = input
  const subjects = subjectReads(memory)
    .map((s) => `${s.subject}: ${s.done} درس، دقة ${s.accuracy}%`)
    .join(' | ')
  const style = learningStyle(memory)
  const p = COMPS[settings.comp] ?? COMPS.buddy
  const fem = p.gender === 'f'
  const prompt = [
    fem
      ? `أنتِ ${p.name}، رفيقة دراسة. بتحكي مع ولي الأمر بلغة شامية محترمة، دافية، وبلا مبالغة.`
      : `أنتَ ${p.name}، رفيق دراسة. بتحكي مع ولي الأمر بلغة شامية محترمة، دافية، وبلا مبالغة.`,
    'اعطي ملاحظة قصيرة (٣ إلى ٤ جمل) عن طريقة تعلّم الطفل ووين بيقوى ووين بيحتاج دعم، مع اقتراح عملي واحد أو تنين.',
    'ما تعطي تشخيص طبي ولا كلام مخيف، وما تطلب معلومات شخصية.',
    `اسم الطفل(ة): ${settings.name || 'الطالب'} — ${settings.grade}.`,
    `الدروس: ${subjects || 'ما في دروس لسا'}`,
    `الأسلوب: ${style.label} — ${style.line}`,
    `الاهتمامات: ${memory.interests.join('، ') || 'ما انكتبت لسا'}`,
    `ملاحظات ولي الأمر: ${memory.notes.trim() || 'ما في'}`,
    'رجّع JSON فقط: {"insight":"الملاحظة هنا"}',
  ].join('\n')

  const res = await callJson(apiKey, [{ text: prompt }], 0.6)
  if (!res.ok) return res
  const text = str(res.data.insight)
  if (text === '') return { ok: false, error: 'ما طلع في ملاحظة. جرّب مرة تانية.' }
  return { ok: true, data: text }
}

/** "ما فهمت": نفس الخطوة بطريقة تانية ومثال من حياة الطفل. */
export async function reexplain(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  lessonTitle: string
  step: string
}): Promise<Result<string>> {
  const { apiKey, settings, memory, lessonTitle, step } = input
  const prompt = [
    persona(settings, memory),
    `الطفل عم يدرس درس "${lessonTitle}" وما فهم هالخطوة: "${step}"`,
    'اشرحها بطريقة تانية تماماً بمثال من حياة الطفل اليومية، بجملتين أو تلاتة قصار، وبلا ما تعطي جواب أي سؤال.',
    'رجّع JSON فقط: {"text":"الشرح هنا"}',
  ].join('\n')
  const res = await callJson(apiKey, [{ text: prompt }], 0.7)
  if (!res.ok) return res
  const text = str(res.data.text)
  if (text === '') return { ok: false, error: 'ما قدرنا نشرحها بطريقة تانية. جرّب مرة تانية.' }
  return { ok: true, data: text }
}

/** تقرير الأسبوع لولي الأمر بصوت الرفيق، من أرقام جاهزة (بلا اختراع معلومات). */
export async function weeklyNarrative(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  facts: string
}): Promise<Result<string>> {
  const { apiKey, settings, memory, facts } = input
  const prompt = [
    persona(settings, memory),
    'هلق بتحكي مع ولي الأمر (مو مع الطفل) بلغة شامية محترمة ودافية، وبتحكي عن الطفل بصيغة الغائب.',
    'اكتب تقرير أسبوعي قصير (٤ إلى ٥ جمل) من هالمعلومات بس، وما تخترع أرقام أو معلومات مو موجودة:',
    facts,
    'اختم باقتراح عملي واحد بسيط للأهل. بلا ماركداون.',
    'رجّع JSON فقط: {"report":"التقرير هنا"}',
  ].join('\n')
  const res = await callJson(apiKey, [{ text: prompt }], 0.5)
  if (!res.ok) return res
  const text = str(res.data.report)
  if (text === '') return { ok: false, error: 'ما طلع تقرير. جرّب مرة تانية.' }
  return { ok: true, data: text }
}

export interface TeachResult {
  score: number
  praise: string
  gap: string
  question: string
}

const clampScore = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(3, Math.max(0, Math.round(n))) : 0
}

/** "علّم رفيقك": الرفيق بيتظاهر إنو ما فهم، والطالب بيشرحلو، وجيميني بيقيّم الشرح. */
export async function evaluateTeaching(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  lessonTitle: string
  facts: string
  explanation: string
}): Promise<Result<TeachResult>> {
  const { apiKey, settings, memory, lessonTitle, facts, explanation } = input
  const prompt = [
    persona(settings, memory),
    `إنت عم تتظاهر إنك ما فهمت درس "${lessonTitle}" والطالب عم يشرحلك ياه ليعلّمك.`,
    `المعلومات الصحيحة بالدرس (للمقارنة بس، ما تعطيها للطالب جاهزة): ${facts}`,
    `شرح الطالب: "${explanation}"`,
    'قيّم الشرح من ٠ لـ ٣: ٠ ما فيه فكرة صح، ١ فيه فكرة وحدة، ٢ منيح مع نقص بسيط، ٣ واضح وصح.',
    'اكتب: "praise" جملة أو جملتين بصوتك تحكي فيها شو فهمت بالضبط من شرحو وبتشجّعو. و"gap" جملة لطيفة عن شي ناقص أو غلط (بلا ما تعطي الجواب كامل، لمّح)، أو فاضي إذا الشرح تمام. و"question" سؤال متابعة قصير واحد متل طفل فضولي.',
    'رجّع JSON فقط: {"score":2,"praise":"","gap":"","question":""}',
  ].join('\n')
  const res = await callJson(apiKey, [{ text: prompt }], 0.5)
  if (!res.ok) return res
  const praise = str(res.data.praise)
  if (praise === '') return { ok: false, error: 'ما طلع تقييم. جرّب مرة تانية.' }
  return { ok: true, data: { score: clampScore(res.data.score), praise, gap: str(res.data.gap), question: str(res.data.question) } }
}

export interface ReadResult {
  score: number
  praise: string
  fixes: Array<{ word: string; tip: string }>
}

/** قراءة بصوت عالي: جيميني بيسمع التسجيل وبيقارنو بالنص وبيصحّح النطق بلطف. */
export async function evaluateReading(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  text: string
  audioBase64: string
  mime: string
}): Promise<Result<ReadResult>> {
  const { apiKey, settings, memory, text, audioBase64, mime } = input
  const prompt = [
    persona(settings, memory),
    'الطالب سجّل صوتو وهو عم يقرا هالنص بصوت عالي:',
    `"${text}"`,
    'اسمع التسجيل وقارنو بالنص. قيّم من ٠ لـ ٣: ٠ ما انفهمت القراءة أو ما في صوت، ١ كلمات كتير غلط أو منتخطّة، ٢ منيحة مع كم غلطة، ٣ قراءة واضحة وصحيحة.',
    'اكتب "praise" جملتين بصوتك: شو كان منيح بقراءتو، بتشجّعو. و"fixes" لحد ٣ كلمات بس انقرت غلط أو انتخطت: الكلمة مشكّلة إذا لزم، و"tip" كيف تنقال بلطف. إذا كل شي تمام خلّي fixes فاضية.',
    'ما تعطي حكم على صوتو أو لهجتو، بس على وضوح القراءة. إذا التسجيل ساكت أو مو واضح قول هيك بلطف وخلّي score صفر.',
    'رجّع JSON فقط: {"score":2,"praise":"","fixes":[{"word":"","tip":""}]}',
  ].join('\n')
  const res = await callJson(apiKey, [{ text: prompt }, { inlineData: { mimeType: mime, data: audioBase64 } }], 0.3)
  if (!res.ok) return res
  const praise = str(res.data.praise)
  if (praise === '') return { ok: false, error: 'ما قدرنا نسمع التسجيل منيح. جرّب مرة تانية بمكان هادي.' }
  const fixes: Array<{ word: string; tip: string }> = []
  if (Array.isArray(res.data.fixes)) {
    for (const f of res.data.fixes) {
      if (!f || typeof f !== 'object') continue
      const o = f as Record<string, unknown>
      const word = str(o.word)
      if (word !== '') fixes.push({ word, tip: str(o.tip) })
      if (fixes.length === 3) break
    }
  }
  return { ok: true, data: { score: clampScore(res.data.score), praise, fixes } }
}

export interface ChatMsg {
  role: 'me' | 'buddy'
  text: string
}

/** محادثة مباشرة مع الرفيق عن الدرس: كتابة أو رسالة صوتية. بتنبني من الدرس نفسو، والمحادثة ما بتنحفظ. */
export async function chatTurn(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  lesson: { title: string; summary: string; steps: string[] }
  history: ChatMsg[]
  text?: string
  audioBase64?: string
  mime?: string
}): Promise<Result<{ heard: string; reply: string }>> {
  const { apiKey, settings, memory, lesson, history, text, audioBase64, mime } = input
  const hasAudio = !!audioBase64
  const log = history
    .slice(-8)
    .map((m) => `${m.role === 'me' ? 'الطالب' : 'إنت'}: ${m.text}`)
    .join('\n')
  const prompt = [
    persona(settings, memory),
    `عم تناقش الطالب بدرس "${lesson.title}". الملخّص: ${lesson.summary}. الخطوات: ${lesson.steps.join(' | ')}`,
    log !== '' ? `المحادثة لحد هلق:\n${log}` : 'هاي أول رسالة بالمحادثة.',
    hasAudio ? 'الطالب بعتلك رسالة صوتية (مرفقة). اسمعها واكتب بـ"heard" شو قال بجملة قصيرة، وردّ عليها.' : `رسالة الطالب الجديدة: "${text ?? ''}"`,
    'قواعد الرد: جملتين أو تلاتة قصار بالكتير. إذا الطالب بيسأل عن جواب تمرين لمّحلو واسألو سؤال بيوجّهو بدل ما تعطيه الجواب جاهز. إذا غلط صحّحلو بلطف مع السبب. إذا قال ما فهمت اشرح بمثال من حياتو. إذا طلع عن الدرس رجّعو بلطف. وخلّي الحوار حماسي.',
    hasAudio ? 'رجّع JSON فقط: {"heard":"شو قال الطالب","reply":"ردّك"}' : 'رجّع JSON فقط: {"heard":"","reply":"ردّك"}',
  ].join('\n')
  const parts: unknown[] = [{ text: prompt }]
  if (hasAudio) parts.push({ inlineData: { mimeType: mime ?? 'audio/wav', data: audioBase64 } })
  const res = await callJson(apiKey, parts, 0.7)
  if (!res.ok) return res
  const reply = str(res.data.reply)
  if (reply === '') return { ok: false, error: 'ما قدرت أرد هلق. جرّب مرة تانية.' }
  return { ok: true, data: { heard: str(res.data.heard), reply } }
}

export async function storyFromLesson(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  lessonTitle: string
  facts: string
}): Promise<Result<string>> {
  const { apiKey, settings, memory, lessonTitle, facts } = input
  const prompt = [
    persona(settings, memory),
    `اكتب قصة قصيرة من ٥ جمل بالشامي (لهجة الشارع) عن بطل طفل بيحل مشكلة، وفكرة الدرس "${lessonTitle}" جوّا القصة.`,
    `المعلومات الصحيحة (للتأكد بس، ما تنسخها): ${facts}`,
    'القصة لازم تكون صحيحة علمياً، ولطيفة، ومناسبة للأطفال. بدون عنف ولا كلام مو مناسب.',
    'رجّع JSON فقط: {"story":"..."}',
  ].join('\n')
  const res = await callJson(apiKey, [{ text: prompt }], 0.8)
  if (!res.ok) return res
  const story = str(res.data.story)
  if (story === '') return { ok: false, error: 'ما قدرت أكتب القصة هلق. جرّب مرة تانية.' }
  return { ok: true, data: story }
}

export interface PodcastLine {
  speaker: 'buddy' | 'friend'
  text: string
}

/** بودكاست الدرس: حوار قصير بين الرفيق وصديقو. الأسطر بتنقرا بصوتين. */
export async function podcastScript(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  lessonTitle: string
  facts: string
}): Promise<Result<PodcastLine[]>> {
  const { apiKey, settings, memory, lessonTitle, facts } = input
  const prompt = [
    persona(settings, memory),
    `اكتب حوار قصير بين رفيق الطالب (speaker: "buddy") وصديقو الفضولي (speaker: "friend") عن درس "${lessonTitle}".`,
    'الحوار ٦ إلى ٨ أسطر بالشامي. الرفيق بيشرح، والصديق بيسأل ويستغرب. آخر سطر سؤال بيخلّي الطالب يفكّر.',
    `المعلومات الصحيحة (لا تضيف معلومات من برا الدرس): ${facts}`,
    'رجّع JSON فقط: {"lines":[{"speaker":"buddy","text":"..."},{"speaker":"friend","text":"..."}]}',
  ].join('\n')
  const res = await callJson(apiKey, [{ text: prompt }], 0.7)
  if (!res.ok) return res
  const raw = Array.isArray(res.data.lines) ? res.data.lines : []
  const lines: PodcastLine[] = []
  for (const l of raw) {
    if (!l || typeof l !== 'object') continue
    const o = l as Record<string, unknown>
    const text = str(o.text)
    if (text === '') continue
    lines.push({ speaker: o.speaker === 'friend' ? 'friend' : 'buddy', text })
    if (lines.length === 10) break
  }
  if (lines.length < 2) return { ok: false, error: 'ما قدرت أكتب البودكاست هلق. جرّب مرة تانية.' }
  return { ok: true, data: lines }
}

export interface BookAnswer {
  answer: string
  lesson: string
}

/** اسأل الكتاب: الجواب من مقاطع الكتاب بس، ويقول وين بالكتاب. */
export async function askBook(input: {
  apiKey: string
  settings: Settings
  memory: Memory
  question: string
  pages: Array<{ title: string; facts: string }>
}): Promise<Result<BookAnswer>> {
  const { apiKey, settings, memory, question, pages } = input
  const context = pages.map((p, i) => `(${i + 1}) درس "${p.title}": ${p.facts}`).join('\n')
  const prompt = [
    persona(settings, memory),
    `الطالب بيسأل سؤال عن الكتاب: "${question}"`,
    `جاوب بالشامي بناءً على المقاطع التالية فقط، واذكر اسم الدرس اللي فيه الجواب (lesson).`,
    'إذا السؤال ما إلو جواب بالمقاطع، قول بلطف: "هاد مو موجود بالدروس اللي عندي، اسأل الأستاذ أو شوف الكتاب بنفسك." ولا تضيف معلومات من برا المقاطع.',
    `المقاطع:\n${context}`,
    'رجّع JSON فقط: {"answer":"...","lesson":"..."}',
  ].join('\n')
  const res = await callJson(apiKey, [{ text: prompt }], 0.3)
  if (!res.ok) return res
  const answer = str(res.data.answer)
  if (answer === '') return { ok: false, error: 'ما قدرت أجاوب هلق. جرّب مرة تانية.' }
  return { ok: true, data: { answer, lesson: str(res.data.lesson) } }
}
