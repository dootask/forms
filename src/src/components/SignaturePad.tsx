import { useEffect, useRef, useState } from 'react'
import { Eraser } from 'lucide-react'
import { useLocale } from '#/lib/i18n'

interface SignaturePadProps {
  value?: string
  disabled?: boolean
  onChange: (dataUrl: string) => void
}

export function SignaturePad({ value, disabled, onChange }: SignaturePadProps) {
  const { t } = useLocale()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)
  const hasStrokeRef = useRef(Boolean(value))
  const [hasStroke, setHasStroke] = useState(Boolean(value))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(280, Math.floor(rect.width || 480))
    const height = 160
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1f2329'
    ctx.lineWidth = 2.4

    if (value && value.startsWith('data:image/')) {
      const img = new Image()
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height)
      }
      img.src = value
      hasStrokeRef.current = true
      setHasStroke(true)
    }
  }, [])

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.setPointerCapture(e.pointerId)
    drawingRef.current = true
    const pt = getPoint(e)
    ctx.beginPath()
    ctx.moveTo(pt.x, pt.y)
    ctx.lineTo(pt.x + 0.01, pt.y + 0.01)
    ctx.stroke()
    hasStrokeRef.current = true
    setHasStroke(true)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const pt = getPoint(e)
    ctx.lineTo(pt.x, pt.y)
    ctx.stroke()
  }

  const finishStroke = () => {
    if (!drawingRef.current) return
    drawingRef.current = false
    const canvas = canvasRef.current
    if (!canvas || !hasStrokeRef.current) return
    onChange(canvas.toDataURL('image/png'))
  }

  const handleClear = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr)
    hasStrokeRef.current = false
    setHasStroke(false)
    onChange('')
  }

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl border border-separator bg-white">
        <canvas
          ref={canvasRef}
          className="block h-[160px] w-full touch-none cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
        {!hasStroke ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-neutral-400">
            {t('signatureHint')}
          </div>
        ) : null}
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-text-3">
          {hasStroke ? t('signedLabel') : t('signatureHint')}
        </span>
        {hasStroke && !disabled ? (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-lg bg-fill px-2.5 py-1 text-xs text-text-2 fm-hover-fill"
          >
            <Eraser className="h-3.5 w-3.5" />
            {t('signatureClear')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
