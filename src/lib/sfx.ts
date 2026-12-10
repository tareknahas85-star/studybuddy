// مؤثرات صوتية لطيفة ومصنوعة برمجياً بـ Web Audio API (بلا ملفات خارجية، بتشتغل أوفلاين).
const KEY = 'sb.sfx.v1'

let ctx: AudioContext | null = null

export function isSfxEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

export function setSfxEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    // تجاهل إذا التخزين محجوب.
  }
}

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      ctx = new Ctor()
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function tone(freq: number, offsetSec: number, durationSec: number, type: OscillatorType = 'sine', peak = 0.1): void {
  if (!isSfxEnabled()) return
  const ac = getCtx()
  if (!ac) return
  try {
    const now = ac.currentTime + offsetSec
    const osc = ac.createOscillator()
    const g = ac.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(peak, now + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)
    osc.connect(g)
    g.connect(ac.destination)
    osc.start(now)
    osc.stop(now + durationSec + 0.02)
  } catch {
    // تجاهل أخطاء الصوت على الأجهزة المقفلة.
  }
}

export function sfxTap(): void {
  tone(560, 0, 0.045, 'triangle', 0.05)
}

export function sfxRight(): void {
  tone(523.25, 0, 0.1, 'sine', 0.1)
  tone(783.99, 0.08, 0.16, 'sine', 0.12)
}

export function sfxWrong(): void {
  tone(330, 0, 0.1, 'triangle', 0.08)
  tone(261.63, 0.09, 0.14, 'triangle', 0.07)
}

export function sfxWin(): void {
  tone(523.25, 0, 0.12, 'triangle', 0.1)
  tone(659.25, 0.09, 0.12, 'triangle', 0.1)
  tone(783.99, 0.18, 0.14, 'triangle', 0.11)
  tone(1046.5, 0.28, 0.28, 'triangle', 0.13)
}

export function sfxCombo(streak: number): void {
  const step = Math.min(Math.max(streak, 1), 8)
  const freq = 480 + step * 55
  tone(freq, 0, 0.09, 'sine', 0.1)
  tone(freq * 1.25, 0.05, 0.11, 'triangle', 0.09)
}

export function sfxCheer(): void {
  tone(660, 0, 0.07, 'sine', 0.09)
  tone(880, 0.07, 0.11, 'sine', 0.11)
}
