// صوت الشخصية الطبيعي: جيميني (Gemini TTS) بيولّد الصوت بصوت بشري حقيقي
// بوصف لهجة شامية دافية، بدل صوت الجهاز الروبوتي.
// بيدعم واجهتَي Gemini (:generateContent مع audio/L16 ← WAV، و /interactions)،
// وبيحفظ المسار الناجح على الجهاز + الكاش بـIndexedDB، وبيرجع لصوت الجهاز عند الضرورة.
import { bumpUsage } from './usage.ts'

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta'
const DB_NAME = 'mila-voice'
const STORE = 'audio'
const MAX_CACHED = 40
const ROUTE_CACHE_KEY = 'sb.tts.route.v1'
const ROUTE_TTL_MS = 7 * 86400000

type TtsRoute =
  | { kind: 'generateContent'; model: string }
  | { kind: 'interactions'; model: string }

const ROUTES: TtsRoute[] = [
  { kind: 'generateContent', model: 'gemini-2.5-flash-preview-tts' },
  { kind: 'interactions', model: 'gemini-3.8-flash-tts' },
  { kind: 'interactions', model: 'gemini-3.8-flash-lite-tts' },
  { kind: 'generateContent', model: 'gemini-2.5-pro-preview-tts' },
]

/** نسخة وصف الصوت: إذا تغيّر الوصف، الصوت المخزّن القديم ما بينستعمل. */
const STYLE_VERSION = 3
const STYLE_F =
  'اقرئي بصوت بنت سورية شامية دافئة وحنونة ومرحة، كأنك أخت كبيرة عم تشرح لطفل بحماس هادي ووضوح ووقفة قصيرة بين الجمل'
const STYLE_M =
  'اقرأ بصوت شاب سوري شامي ودود ومرح، كأنك أخ كبير عم يساعد أخوه الصغير بحماس هادي ووضوح ووقفة قصيرة بين الجمل'

export interface VoiceOption {
  id: string
  label: string
  /** صوت بنت ولا صبي — الأهل بيختاروا اللي بيناسب الطفل. */
  group: 'بنت' | 'صبي'
}

export const VOICES: VoiceOption[] = [
  { id: 'Sulafat', label: 'دافية وحنونة', group: 'بنت' },
  { id: 'Achernar', label: 'ناعمة وهادية', group: 'بنت' },
  { id: 'Leda', label: 'شابة ومرحة', group: 'بنت' },
  { id: 'Aoede', label: 'خفيفة وحيوية', group: 'بنت' },
  { id: 'Puck', label: 'مرح ومتحمس', group: 'صبي' },
  { id: 'Achird', label: 'ودود وهادي', group: 'صبي' },
]

export const DEFAULT_VOICE = 'Sulafat'

/** وصف اللهجة بيناسب جنس الصوت: الأنثوي للبنات والذكري للصبيان. */
function styleFor(voice: string): string {
  const option = VOICES.find((v) => v.id === voice)
  return option?.group === 'صبي' ? STYLE_M : STYLE_F
}

export interface SpeakOptions {
  text: string
  apiKey: string
  voice: string
}

export interface SpeakCallbacks {
  /** أول ما يبلّش الصوت فعليًا (بعد ما يخلص التوليد). */
  onStart?: () => void
  onEnd?: () => void
  /** فشل التوليد كله — عادةً منرجّع لصوت الجهاز. */
  onError?: (error: unknown) => void
}

export function naturalReady(apiKey: string): boolean {
  if (apiKey.trim() === '') return false
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  return true
}

// ---------- تشغيل الصوت (Web Audio + HTMLAudio احتياطي) ----------

let ctx: AudioContext | null = null
let source: AudioBufferSourceNode | null = null
let htmlAudio: HTMLAudioElement | null = null
let htmlAudioUrl: string | null = null
let session = 0
let stopped = false

export function primeVoice(): void {
  try {
    if (typeof window === 'undefined') return
    if (ctx === null) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      ctx = new Ctor()
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    // ما في صوت بالمتصفح — منكمّل بلا ضرر.
  }
}

function stopSource(): void {
  if (source !== null) {
    try {
      source.stop()
    } catch {
      // المصدر ممكن يكون خلص من حاله.
    }
    source = null
  }
  if (htmlAudio !== null) {
    try {
      htmlAudio.pause()
      htmlAudio.src = ''
    } catch {
      // ما في شي نعمله.
    }
    htmlAudio = null
  }
  if (htmlAudioUrl !== null) {
    URL.revokeObjectURL(htmlAudioUrl)
    htmlAudioUrl = null
  }
}

export function stopNatural(): void {
  stopped = true
  session += 1
  stopSource()
}

// ---------- تغليف PCM الخام بـ WAV قياسي ----------

function hasContainerHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false
  // RIFF (WAV)
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return true
  // OggS
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return true
  // ID3 (MP3)
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true
  // MP3 frame sync
  if (bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2)) return true
  return false
}

/**
 * Gemini TTS بيرجّع غالباً صوت PCM خام (16-bit LE، مونو، ٢٤ كيلوهرتز) بدون ترويسة WAV،
 * فـ Web Audio API ما بيقدر يفكّو إلا إذا لفّيناه بترويسة RIFF/WAVE قياسية.
 */
export function wrapPcm16ToWav(pcmBytes: Uint8Array, sampleRate = 24000): ArrayBuffer {
  if (hasContainerHeader(pcmBytes)) {
    const copy = new ArrayBuffer(pcmBytes.byteLength)
    new Uint8Array(copy).set(pcmBytes)
    return copy
  }
  const dataLen = pcmBytes.byteLength - (pcmBytes.byteLength % 2)
  const buf = new ArrayBuffer(44 + dataLen)
  const v = new DataView(buf)
  const str = (at: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) v.setUint8(at + i, s.charCodeAt(i))
  }
  str(0, 'RIFF')
  v.setUint32(4, 36 + dataLen, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true) // PCM chunk size
  v.setUint16(20, 1, true) // PCM format
  v.setUint16(22, 1, true) // mono
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * 2, true) // byte rate = sampleRate * channels * 2
  v.setUint16(32, 2, true) // block align
  v.setUint16(34, 16, true) // bits per sample
  str(36, 'data')
  v.setUint32(40, dataLen, true)
  new Uint8Array(buf, 44).set(pcmBytes.subarray(0, dataLen))
  return buf
}

// ---------- تخزين الصوت والمسار الناجح على الجهاز ----------

function readCachedRoute(): TtsRoute | null {
  try {
    const raw = localStorage.getItem(ROUTE_CACHE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as { kind?: string; model?: string; ts?: number }
    if (
      (p.kind === 'generateContent' || p.kind === 'interactions') &&
      typeof p.model === 'string' &&
      p.model !== '' &&
      typeof p.ts === 'number' &&
      Date.now() - p.ts < ROUTE_TTL_MS
    ) {
      return { kind: p.kind, model: p.model }
    }
  } catch {
    // تجاهل إذا localStorage محجوب.
  }
  return null
}

function rememberRoute(r: TtsRoute): void {
  try {
    localStorage.setItem(ROUTE_CACHE_KEY, JSON.stringify({ ...r, ts: Date.now() }))
  } catch {
    // ما في شي نعمله.
  }
}

function candidateRoutes(): TtsRoute[] {
  const cached = readCachedRoute()
  if (!cached) return [...ROUTES]
  return [cached, ...ROUTES.filter((r) => !(r.kind === cached.kind && r.model === cached.model))]
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    let req: IDBOpenDBRequest
    try {
      req = indexedDB.open(DB_NAME, 1)
    } catch {
      resolve(null)
      return
    }
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(null)
  })
  return dbPromise
}

async function readAudio(key: string): Promise<ArrayBuffer | null> {
  const db = await openDb()
  if (db === null) return null
  return await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(key)
      req.onsuccess = () => resolve(req.result instanceof ArrayBuffer ? req.result : null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function writeAudio(key: string, data: ArrayBuffer): Promise<void> {
  const db = await openDb()
  if (db === null) return
  try {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    store.put(data, key)
    const keysReq = store.getAllKeys()
    keysReq.onsuccess = () => {
      const keys = keysReq.result
      if (keys.length > MAX_CACHED) {
        for (const old of keys.slice(0, keys.length - MAX_CACHED)) store.delete(old)
      }
    }
  } catch {
    // التخزين ممتلئ: منكمل بالصوت بس بلا كاش.
  }
}

// ---------- نداء جيميني ----------

async function hashKey(text: string): Promise<string> {
  try {
    const bytes = new TextEncoder().encode(text)
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    let h = 2166136261
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    return (h >>> 0).toString(16)
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const raw = atob(b64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i)
  return out
}

function pickInteractionAudio(json: unknown): string | null {
  const j = json as { steps?: unknown; output_audio?: { data?: unknown } }
  const steps = Array.isArray(j?.steps) ? (j.steps as Array<{ content?: unknown }>) : []
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const content = Array.isArray(steps[i]?.content) ? (steps[i].content as Array<{ type?: string; data?: unknown }>) : []
    for (let k = content.length - 1; k >= 0; k -= 1) {
      const block = content[k]
      if (block?.type === 'audio' && typeof block.data === 'string') return block.data
    }
  }
  const alt = j?.output_audio?.data
  return typeof alt === 'string' ? alt : null
}

function pickGenerateContentAudio(json: unknown): { data: string; sampleRate: number } | null {
  const j = json as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ inlineData?: { data?: unknown; mimeType?: unknown } }>
      }
    }>
  }
  const parts = j?.candidates?.[0]?.content?.parts
  if (!Array.isArray(parts)) return null
  for (const part of parts) {
    const d = part?.inlineData?.data
    if (typeof d === 'string' && d.length > 0) {
      const mime = typeof part.inlineData?.mimeType === 'string' ? part.inlineData.mimeType : ''
      const match = /rate=(\d+)/i.exec(mime)
      const rate = match ? parseInt(match[1], 10) || 24000 : 24000
      return { data: d, sampleRate: rate }
    }
  }
  return null
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 25000)
  try {
    return await fetch(url, { ...init, signal: ctl.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function generate(text: string, opts: SpeakOptions): Promise<ArrayBuffer> {
  const key = await hashKey(`${opts.voice}|${STYLE_VERSION}|${text}`)
  const cached = await readAudio(key)
  if (cached) return cached

  let lastError: unknown = new Error('tts-failed')
  for (const route of candidateRoutes()) {
    try {
      bumpUsage('tts')
      const headers = { 'x-goog-api-key': opts.apiKey.trim(), 'Content-Type': 'application/json' }
      const res =
        route.kind === 'generateContent'
          ? await fetchWithTimeout(`${API_ROOT}/models/${route.model}:generateContent`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                contents: [{ parts: [{ text: `${styleFor(opts.voice)}:\n${text}` }] }],
                generationConfig: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: opts.voice },
                    },
                  },
                },
              }),
            })
          : await fetchWithTimeout(`${API_ROOT}/interactions`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                model: route.model,
                input: [
                  {
                    type: 'user_input',
                    content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: styleFor(opts.voice) }] }],
                  },
                ],
                response_format: { type: 'audio' },
                generation_config: { speech_config: [{ voice: opts.voice }] },
              }),
            })

      if (!res.ok) {
        lastError = new Error(`tts-${res.status}`)
        // مفتاح مرفوض أو صلاحية غير مسموحة بس بتوقف المحاولات فوراً؛ أما 400/404/429 بتجرّب المسار التاني.
        if (res.status === 401 || res.status === 403) break
        continue
      }

      const json: unknown = await res.json()
      let buffer: ArrayBuffer | null = null
      if (route.kind === 'generateContent') {
        const picked = pickGenerateContentAudio(json)
        if (picked) buffer = wrapPcm16ToWav(base64ToBytes(picked.data), picked.sampleRate)
      } else {
        const data = pickInteractionAudio(json)
        if (data) buffer = wrapPcm16ToWav(base64ToBytes(data), 24000)
      }
      if (!buffer) {
        lastError = new Error('tts-no-audio')
        continue
      }
      rememberRoute(route)
      await writeAudio(key, buffer)
      return buffer
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

/** تقسيم الشرح لمقاطع صغيرة: أول مقطع قصير حتى يبلّش الصوت بسرعة. */
function splitText(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean === '') return []
  const parts = clean.split(/(?<=[.!؟?:])\s+/)
  const out: string[] = []
  let current = ''
  let limit = 130
  for (const part of parts) {
    if (current !== '' && current.length + part.length > limit) {
      out.push(current.trim())
      current = part
      limit = 260
    } else {
      current = current === '' ? part : `${current} ${part}`
    }
  }
  if (current.trim() !== '') out.push(current.trim())
  return out
}

async function decodeAndPlay(wavData: ArrayBuffer, onStart: () => void): Promise<void> {
  primeVoice()
  if (ctx !== null) {
    try {
      if (ctx.state === 'suspended') await ctx.resume()
      const audio = await ctx.decodeAudioData(wavData.slice(0))
      await new Promise<void>((resolve) => {
        if (ctx === null) {
          resolve()
          return
        }
        const node = ctx.createBufferSource()
        node.buffer = audio
        node.connect(ctx.destination)
        node.onended = () => {
          if (source === node) source = null
          resolve()
        }
        source = node
        onStart()
        try {
          node.start()
        } catch {
          resolve()
        }
      })
      return
    } catch {
      // احتياطي لمتصفحات WebView القديمة: تشغيل عبر HTMLAudioElement.
    }
  }

  await new Promise<void>((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([wavData], { type: 'audio/wav' }))
    const el = new Audio(url)
    htmlAudio = el
    htmlAudioUrl = url
    const cleanup = () => {
      if (htmlAudio === el) htmlAudio = null
      if (htmlAudioUrl === url) {
        URL.revokeObjectURL(url)
        htmlAudioUrl = null
      }
    }
    el.onplay = () => onStart()
    el.onended = () => {
      cleanup()
      resolve()
    }
    el.onerror = () => {
      cleanup()
      reject(new Error('html-audio-failed'))
    }
    el.play().catch((err) => {
      cleanup()
      reject(err)
    })
  })
}

/** بيولّد ويشغّل الشرح بصوت الشخصية الطبيعي. بيرجّع false إذا ما في إمكانية صوت. */
export function speakNatural(opts: SpeakOptions, cb: SpeakCallbacks = {}): boolean {
  primeVoice()
  stopNatural()
  stopped = false
  const mine = session
  const stale = (): boolean => stopped || session !== mine

  const run = async (): Promise<void> => {
    const chunks = splitText(opts.text)
    if (chunks.length === 0) {
      cb.onEnd?.()
      return
    }
    let pending: Promise<ArrayBuffer> | null = null
    let started = false
    for (let i = 0; i < chunks.length; i += 1) {
      const current = pending ?? generate(chunks[i], opts)
      pending = i + 1 < chunks.length ? generate(chunks[i + 1], opts) : null
      const wav = await current
      if (stale()) return
      await decodeAndPlay(wav, () => {
        if (!started) {
          started = true
          cb.onStart?.()
        }
      })
      if (stale()) return
    }
    cb.onEnd?.()
  }

  void run().catch((error: unknown) => {
    if (!stale()) cb.onError?.(error)
  })
  return true
}
