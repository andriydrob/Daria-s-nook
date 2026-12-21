import { t } from '../i18n/uk'
import { useId, useState, type ReactNode } from 'react'
import { uploadImage, type Bucket } from '../lib/images'

type Props = { bucket: Bucket; label: string; onUploaded: (url: string) => void; children: ReactNode }

/** A button that opens the photo picker, compresses the image and uploads it. Shows its own error. */
export function ImagePicker({ bucket, label, onUploaded, children }: Props) {
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // allow picking the same file again
    if (!file) return
    setBusy(true)
    setError('')
    try {
      onUploaded(await uploadImage(bucket, file))
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.uploadFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <label htmlFor={id} aria-busy={busy} className={`flex cursor-pointer flex-col items-center gap-2 has-focus-visible:outline-2 has-focus-visible:outline-accent ${busy ? 'animate-pulse' : ''}`}>
        {children}
        <span className="min-h-11 content-center font-semibold text-accent">{label}</span>
      </label>
      {/* accept limits the picker; the real checks are in compressImage and the storage bucket */}
      <input id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onChange} disabled={busy} />
      {error && <p role="alert" className="text-sm text-accent">{error}</p>}
    </div>
  )
}
