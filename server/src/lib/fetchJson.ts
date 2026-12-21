import type { z } from 'zod'

// Open Library asks API clients to identify themselves
const HEADERS = { 'User-Agent': "DariasNook/1.0 (book social app)", Accept: 'application/json' }

const cache = new Map<string, { expires: number; value: unknown }>()
const MAX_CACHE_ENTRIES = 500

/**
 * GET a JSON API with a timeout, validate the response with zod (external data is untrusted),
 * and keep it in an in-memory cache. On Vercel the cache lives as long as a warm function instance,
 * which is enough to absorb repeated searches; the CDN cache (Cache-Control) handles the rest.
 */
export async function fetchJson<S extends z.ZodType>(
  url: string,
  schema: S,
  ttlMs = 60 * 60 * 1000,
  timeoutMs = 5000,
  headers: Record<string, string> = {}, // e.g. an API key: kept out of the URL so it never shows up in logs
): Promise<z.output<S>> {
  const hit = cache.get(url)
  if (hit && hit.expires > Date.now()) return schema.parse(hit.value)

  const res = await fetch(url, { headers: { ...HEADERS, ...headers }, signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`${url} responded ${res.status}`)
  const value = schema.parse(await res.json())

  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!) // drop the oldest entry
  cache.set(url, { expires: Date.now() + ttlMs, value })
  return value
}
