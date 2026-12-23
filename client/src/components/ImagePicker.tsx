import { t } from '../i18n/uk'
import { useId, useState, type ReactNode } from 'react'
import { uploadImage, type Bucket, type Crop } from '../lib/images'
import { AvatarCropper } from './AvatarCropper'

type Props = { bucket: Bucket; label: string; onUploaded: (url: string) => void; children: ReactNode }

/** A button that opens the photo picker, compresses the image and uploads it. Avatars are cropped first. Shows its own error. */
export function ImagePicker({ bucket, label, onUploaded, children }: Props) {
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [cropping, setCropping] = useState<{ file: File; url: string } | null>(null)

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // allow picking the same file again
    if (!file) return
    setError('')
    if (bucket === 'avatars') setCropping({ file, url: URL.createObjectURL(file) })
    else void upload(file)
  }

  const closeCropper = () => {
    if (cropping) URL.revokeObjectURL(cropping.url)
    setCropping(null)
  }

  const upload = async (file: File, crop?: Crop) => {
    setBusy(true)
    try {
      onUploaded(await uploadImage(bucket, file, undefined, crop))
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
      {cropping && (
        <AvatarCropper
          url={cropping.url}
          onClose={closeCropper}
          onError={() => {
            closeCropper()
            setError(t.common.imageProcess)
          }}
          onDone={(crop) => {
            closeCropper()
            void upload(cropping.file, crop)
          }}
        />
      )}
    </div>
  )
}
