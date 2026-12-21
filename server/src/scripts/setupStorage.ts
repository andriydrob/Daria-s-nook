// Creates (or updates) the public Supabase Storage buckets for avatars and book covers.
// Run once: npm run setup:storage -w server   (needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env)
import { storageAuthHeaders } from '../uploads/storage.js'

const url = process.env.SUPABASE_URL?.replace(/\/$/, '')
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env')

const headers = { ...storageAuthHeaders(key), 'Content-Type': 'application/json' }
// Limits are enforced by Supabase itself, so a modified client can't upload a 50 MB file or an .html page
const settings = { public: true, file_size_limit: 2 * 1024 * 1024, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] }

// shortcut: note photos sit in a public bucket under unguessable UUID names, switch to a private bucket with signed URLs if notes hold sensitive photos
for (const id of ['avatars', 'covers', 'notes']) {
  const created = await fetch(`${url}/storage/v1/bucket`, { method: 'POST', headers, body: JSON.stringify({ id, name: id, ...settings }) })
  if (created.ok) {
    console.log(`Created bucket "${id}"`)
    continue
  }
  const updated = await fetch(`${url}/storage/v1/bucket/${id}`, { method: 'PUT', headers, body: JSON.stringify(settings) })
  if (!updated.ok) throw new Error(`Bucket "${id}": ${created.status} ${await created.text()} / ${updated.status} ${await updated.text()}`)
  console.log(`Updated bucket "${id}"`)
}
