import { useEffect, useRef, useState } from 'react'
import { sfxTap } from '../lib/sfx.ts'

interface Pt {
  x: number
  y: number
}

interface Stroke {
  color: string
  points: Pt[]
}

const COLORS = ['#1E3A5F', '#E04F70', '#1F7A4F', '#D97706'] as const

/** لوح مسودة باللمس جوّا الأسئلة والامتحان ليجرّب الطفل الحساب أو الكتابة بإيدو. */
export default function Scratchpad() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)
  const [color, setColor] = useState<string>(COLORS[0])
  const [strokes, setStrokes] = useState<Stroke[]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.max(240, Math.round(rect.width * dpr))
    const h = Math.round(190 * dpr)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, rect.width, 190)

    // خطوط خفيفة متل دفتر الحساب
    ctx.strokeStyle = 'rgba(130, 165, 210, 0.28)'
    ctx.lineWidth = 1
    for (let y = 26; y < 190; y += 28) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(rect.width, y)
      ctx.stroke()
    }

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 3.5
    for (const s of strokes) {
      if (s.points.length === 0) continue
      ctx.strokeStyle = s.color
      ctx.beginPath()
      ctx.moveTo(s.points[0].x, s.points[0].y)
      if (s.points.length === 1) {
        ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1)
      } else {
        for (let i = 1; i < s.points.length; i += 1) ctx.lineTo(s.points[i].x, s.points[i].y)
      }
      ctx.stroke()
    }
  }, [strokes])

  const pointOf = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drawingRef.current = true
    const pt = pointOf(e)
    setStrokes((prev) => [...prev, { color, points: [pt] }])
  }

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    const pt = pointOf(e)
    setStrokes((prev) => {
      if (prev.length === 0) return prev
      const next = [...prev]
      const last = next[next.length - 1]
      next[next.length - 1] = { ...last, points: [...last.points, pt] }
      return next
    })
  }

  const up = () => {
    drawingRef.current = false
  }

  return (
    <div className="scratch-wrap" role="region" aria-label="لوح المسودة">
      <div className="scratch-bar">
        <div className="row" style={{ gap: 6 }}>
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="scratch-dot"
              style={{ background: c }}
              aria-pressed={color === c}
              aria-label="لون القلم"
              onClick={() => {
                sfxTap()
                setColor(c)
              }}
            />
          ))}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            className="btn small"
            disabled={strokes.length === 0}
            onClick={() => {
              sfxTap()
              setStrokes((prev) => prev.slice(0, -1))
            }}
          >
            تراجع
          </button>
          <button
            type="button"
            className="btn small"
            disabled={strokes.length === 0}
            onClick={() => {
              sfxTap()
              setStrokes([])
            }}
          >
            مسح
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="scratch-canvas"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
    </div>
  )
}
