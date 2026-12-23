import { useRef, useState } from 'react'
import { t } from '../i18n/uk'
import { cropAround, type Crop } from '../lib/images'
import { Button } from './Button'
import { Sheet } from './Sheet'

type Props = { url: string; onClose: () => void; onError: () => void; onDone: (crop: Crop) => void }

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** Drag (or arrow keys) and zoom to choose which part of the photo the round avatar shows. */
export function AvatarCropper({ url, onClose, onError, onDone }: Props) {
  const [photo, setPhoto] = useState({ width: 1, height: 1 })
  const [loaded, setLoaded] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 })
  const last = useRef({ x: 0, y: 0 }) // previous finger position; iOS doesn't fill movementX for touch
  const crop = cropAround(photo.width, photo.height, zoom, center.x, center.y)

  // Shares of the visible square. Starts from the clamped crop, so dragging past an edge leaves no dead zone
  const move = (dx: number, dy: number) =>
    setCenter((c) => {
      const from = cropAround(photo.width, photo.height, zoom, c.x, c.y)
      return { x: from.x + from.size * (0.5 + dx), y: from.y + from.size * (0.5 + dy) }
    })

  return (
    <Sheet open onClose={onClose} title={t.profile.cropTitle}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-muted">{t.profile.cropHint}</p>
        <div
          role="group"
          aria-label={t.profile.cropHint}
          tabIndex={0}
          onPointerDown={(e) => {
            if (!e.isPrimary) return
            e.currentTarget.setPointerCapture(e.pointerId)
            last.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerMove={(e) => {
            if (!e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            const side = e.currentTarget.clientWidth
            move((last.current.x - e.clientX) / side, (last.current.y - e.clientY) / side)
            last.current = { x: e.clientX, y: e.clientY }
          }}
          onKeyDown={(e) => {
            const arrow = ARROWS[e.key]
            if (!arrow) return
            e.preventDefault() // don't scroll the sheet
            move(arrow[0] * 0.05, arrow[1] * 0.05)
          }}
          className="relative mx-auto aspect-square w-full max-w-72 cursor-grab touch-none overflow-hidden rounded-2xl bg-surface-2 select-none focus-visible:outline-2 focus-visible:outline-accent active:cursor-grabbing"
        >
          <img
            src={url}
            alt=""
            draggable={false}
            onLoad={(e) => {
              const { naturalWidth: width, naturalHeight: height } = e.currentTarget
              setPhoto({ width, height })
              setCenter({ x: width / 2, y: height / 2 })
              setLoaded(true)
            }}
            onError={onError}
            className="absolute max-w-none"
            style={{
              width: `${(photo.width / crop.size) * 100}%`,
              left: `${(-crop.x / crop.size) * 100}%`,
              top: `${(-crop.y / crop.size) * 100}%`,
            }}
          />
          {/* Dims everything outside the round avatar */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_100vmax_rgb(0_0_0/0.5)]" />
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">{t.profile.cropZoom}</span>
          {/* form="": Enter here must not submit the profile form around the sheet */}
          <input form="" type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="h-11 w-full cursor-pointer accent-accent" />
        </label>
        <Button disabled={!loaded} onClick={() => onDone(crop)}>{t.profile.cropDone}</Button>
      </div>
    </Sheet>
  )
}
