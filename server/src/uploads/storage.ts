import { randomUUID } from 'node:crypto'
import { ApiError } from '../lib/errors.js'
import type { UploadTarget } from '../shared/types.js'

/** Supabase Storage via its REST API (no SDK needed). The service key stays on the server. */
export type StorageConfig = { url: string; serviceKey: string }
export type Bucket = 'avatars' | 'covers' | 'notes'

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

const publicPrefix = (storage: StorageConfig, bucket: Bucket, userId: string) =>
  `${storage.url}/storage/v1/object/public/${bucket}/${userId}/`

/** True if the URL points to a file this user uploaded to this bucket (files live under "<userId>/"). */
export const isOwnUpload = (storage: StorageConfig | null, bucket: Bucket, userId: string, url: string) =>
  !!storage && url.startsWith(publicPrefix(storage, bucket, userId)) && !url.includes('..')

/**
 * New Supabase secret keys ("sb_secret_…") go only in the apikey header; the gateway turns them into a JWT itself.
 * Legacy service_role keys are JWTs ("eyJ…") and are also sent as a Bearer token.
 */
export const storageAuthHeaders = (serviceKey: string): Record<string, string> =>
  serviceKey.startsWith('eyJ') ? { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } : { apikey: serviceKey }

const authHeaders = (storage: StorageConfig) => storageAuthHeaders(storage.serviceKey)

/**
 * The server decides the file path (the user's own folder) and asks Supabase for a one-time signed upload URL.
 * The browser then uploads the file straight to Supabase, so image bytes never pass through our function.
 * Size (2 MB) and type limits are enforced by the bucket settings (see scripts/setupStorage.ts).
 */
export async function createSignedUpload(storage: StorageConfig | null, bucket: Bucket, userId: string, contentType: string): Promise<UploadTarget> {
  if (!storage) throw new ApiError(503, 'uploads_disabled', 'Завантаження фото поки не налаштоване')

  const path = `${userId}/${randomUUID()}.${EXT[contentType] ?? 'jpg'}`
  const res = await fetch(`${storage.url}/storage/v1/object/upload/sign/${bucket}/${path}`, {
    method: 'POST',
    headers: authHeaders(storage),
  })
  if (!res.ok) throw new ApiError(502, 'storage_error', 'Не вдалося підготувати завантаження. Спробуй ще раз')
  const { url } = (await res.json()) as { url: string }

  return { uploadUrl: `${storage.url}/storage/v1${url}`, publicUrl: `${publicPrefix(storage, bucket, userId)}${path.split('/')[1]}` }
}

/** Best effort: a leftover file is not worth failing the user's action over. */
export async function deleteUpload(storage: StorageConfig | null, bucket: Bucket, userId: string, url: string | null) {
  if (!storage || !url || !isOwnUpload(storage, bucket, userId, url)) return
  const path = url.slice(`${storage.url}/storage/v1/object/public/${bucket}/`.length)
  await fetch(`${storage.url}/storage/v1/object/${bucket}/${path}`, { method: 'DELETE', headers: authHeaders(storage) }).catch(() => {})
}
