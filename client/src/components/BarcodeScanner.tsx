import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n/uk'
import { getBarcodeDetector, isIsbnBarcode } from '../lib/barcode'
import { Button } from './Button'
import { BarcodeIcon } from './icons'
import { TextField } from './TextField'

/**
 * Finds an ISBN three ways: live camera (needs https), a photo of the barcode (works everywhere,
 * including iPhone home-screen apps and plain-http previews), or typing the number.
 */
export function BarcodeScanner({ onIsbn, busy }: { onIsbn: (isbn: string) => void; busy: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const [cameraFailed, setCameraFailed] = useState(() => !navigator.mediaDevices?.getUserMedia)
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')

  // Latest callback in a ref, so a new parent render doesn't restart the camera
  const onIsbnRef = useRef(onIsbn)
  useEffect(() => {
    onIsbnRef.current = onIsbn
  }, [onIsbn])

  useEffect(() => {
    if (cameraFailed) return
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        const el = video.current
        if (stopped || !el) return
        el.srcObject = stream
        await el.play()
        const detector = await getBarcodeDetector()
        // A few checks per second is plenty for a barcode held still, and spares the battery
        const tick = async () => {
          if (stopped) return
          const codes = el.readyState >= 2 ? await detector.detect(el).catch(() => []) : []
          const isbn = codes.map((c) => c.rawValue).find(isIsbnBarcode)
          if (isbn) {
            navigator.vibrate?.(40)
            onIsbnRef.current(isbn)
            return
          }
          timer = setTimeout(tick, 250)
        }
        void tick()
      } catch {
        if (!stopped) setCameraFailed(true) // permission denied, no camera, or an insecure (http) page
      }
    })()

    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop()) // turns the camera light off
    }
  }, [cameraFailed])

  const fromPhoto = async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      const codes = await (await getBarcodeDetector()).detect(await createImageBitmap(file))
      const isbn = codes.map((c) => c.rawValue).find(isIsbnBarcode)
      if (isbn) onIsbnRef.current(isbn)
      else setError(t.add.notDetected)
    } catch {
      setError(t.add.notDetected)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {cameraFailed ? (
        <p className="rounded-card bg-surface-2 p-4 text-sm text-ink-muted">{t.add.noCamera}</p>
      ) : (
        <div className="relative overflow-hidden rounded-card bg-black">
          <video ref={video} muted playsInline aria-label={t.add.pointCamera} className="aspect-[4/3] w-full object-cover" />
          {/* Aiming frame: a wide, short box the size of a barcode */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-10 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-white/80 shadow-[0_0_0_999px_rgb(0_0_0/0.35)]" />
          <p className="absolute inset-x-0 bottom-3 text-center text-sm font-semibold text-white">{t.add.pointCamera}</p>
        </div>
      )}

      <label className={`${busy ? 'pointer-events-none opacity-50' : ''} flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-surface-2 px-5 font-semibold active:scale-[0.97]`}>
        <BarcodeIcon /> {t.add.takePhoto}
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void fromPhoto(e.target.files?.[0])} />
      </label>

      <form
        noValidate
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (manual) onIsbnRef.current(manual)
        }}
      >
        <TextField label={t.add.isbnLabel} value={manual} onChange={(e) => setManual(e.target.value.replace(/[^\dXx-]/g, ''))} inputMode="numeric" className="flex-1" />
        <Button type="submit" variant="secondary" disabled={!manual || busy}>{t.add.find}</Button>
      </form>
      {error && <p role="alert" className="text-sm text-accent">{error}</p>}
    </div>
  )
}
