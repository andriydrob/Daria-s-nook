import { endpoints } from '../api/endpoints'

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85))

/**
 * Shrinks a photo on the device before upload: longest side ≤ maxSize px, WebP (or JPEG where WebP encoding
 * isn't supported). A 5 MB phone photo becomes ~50 KB: faster upload, less storage, and EXIF data is dropped.
 */
export async function compressImage(file: File, maxSize = 512): Promise<Blob> {
  if (!ALLOWED.includes(file.type)) throw new Error('Підходять лише JPG, PNG або WebP')

  const bitmap = await createImageBitmap(file) // applies EXIF rotation in modern browsers
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  let blob = await toBlob(canvas, 'image/webp')
  // Older Safari silently returns PNG for unsupported WebP: fall back to JPEG
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg')
  if (!blob) throw new Error('Не вдалося обробити зображення')
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error('Зображення завелике, максимум 2 МБ')
  return blob
}

/** Compress, get a signed URL from our API, upload straight to Supabase Storage, return the public URL. */
export type Bucket = 'avatars' | 'covers' | 'notes'

export async function uploadImage(bucket: Bucket, file: File, maxSize = 512): Promise<string> {
  const blob = await compressImage(file, maxSize)
  const { uploadUrl, publicUrl } = await endpoints.signUpload(bucket, blob.type)
  const res = await fetch(uploadUrl, { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type } })
  if (!res.ok) throw new Error('Не вдалося завантажити зображення')
  return publicUrl
}
