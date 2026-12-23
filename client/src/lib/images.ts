import { t } from '../i18n/uk'
import { endpoints } from '../api/endpoints'

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85))

/** A square part of a photo, in the photo's own pixels. */
export type Crop = { x: number; y: number; size: number }

/** The square seen at this zoom (1 = as much as fits) around a point, moved back inside the photo if it sticks out. */
export function cropAround(width: number, height: number, zoom: number, centerX: number, centerY: number): Crop {
  const size = Math.min(width, height) / zoom
  const inside = (center: number, side: number) => Math.min(Math.max(center - size / 2, 0), side - size)
  return { x: inside(centerX, width), y: inside(centerY, height), size }
}

/**
 * Shrinks a photo on the device before upload: longest side ≤ maxSize px, WebP (or JPEG where WebP encoding
 * isn't supported). With `crop`, only that square is kept. A 5 MB phone photo becomes ~50 KB: faster upload, less storage, and EXIF data is dropped.
 */
export async function compressImage(file: File, maxSize = 512, crop?: Crop): Promise<Blob> {
  if (!ALLOWED.includes(file.type)) throw new Error(t.common.imageTypes)

  const bitmap = await createImageBitmap(file) // applies EXIF rotation in modern browsers
  const { x, y, width, height } = crop ? { ...crop, width: crop.size, height: crop.size } : { x: 0, y: 0, width: bitmap.width, height: bitmap.height }
  const scale = Math.min(1, maxSize / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, x, y, width, height, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  let blob = await toBlob(canvas, 'image/webp')
  // Older Safari silently returns PNG for unsupported WebP: fall back to JPEG
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg')
  if (!blob) throw new Error(t.common.imageProcess)
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error(t.common.imageTooBig)
  return blob
}

/** Compress, get a signed URL from our API, upload straight to Supabase Storage, return the public URL. */
export type Bucket = 'avatars' | 'covers' | 'notes'

export async function uploadImage(bucket: Bucket, file: File, maxSize = 512, crop?: Crop): Promise<string> {
  const blob = await compressImage(file, maxSize, crop)
  const { uploadUrl, publicUrl } = await endpoints.signUpload(bucket, blob.type)
  const res = await fetch(uploadUrl, { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type } })
  if (!res.ok) throw new Error(t.common.uploadFailed)
  return publicUrl
}
