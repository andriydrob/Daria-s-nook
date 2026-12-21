import { z } from 'zod'
import { fetchJson } from '../lib/fetchJson.js'
import type { BookSummary } from '../shared/types.js'
import type { NewBook } from './gutenberg.js'

const BASE = 'https://www.googleapis.com/books/v1/volumes'

export const googleBooksPageUrl = (volumeId: string) => `https://books.google.com/books?id=${encodeURIComponent(volumeId)}`

/** Google volume ids are short url-safe strings ("zyTCAlFPjgYC"); anything else is rejected before calling the API. */
export const isVolumeId = (id: string) => /^[\w-]{8,16}$/.test(id)

const volumeInfo = z.object({
  title: z.string(),
  authors: z.array(z.string()).optional(),
  publisher: z.string().optional(),
  publishedDate: z.string().optional(), // "2005", "2005-03" or "2005-03-17"
  description: z.string().optional(),
  industryIdentifiers: z.array(z.object({ type: z.string(), identifier: z.string() })).optional(),
  pageCount: z.number().optional(),
  categories: z.array(z.string()).optional(),
  imageLinks: z.object({ thumbnail: z.string().optional() }).optional(),
  language: z.string().optional(),
})
const volume = z.object({ id: z.string(), volumeInfo })
type VolumeInfo = z.infer<typeof volumeInfo>

/** ISBN-10 → ISBN-13 (prefix 978 + new check digit), so editions from different sources compare equal. */
export function toIsbn13(isbn: string): string | null {
  const digits = isbn.replace(/[^\dX]/gi, '').toUpperCase()
  if (/^97[89]\d{10}$/.test(digits)) return digits
  if (!/^\d{9}[\dX]$/.test(digits)) return null
  const core = `978${digits.slice(0, 9)}`
  const sum = [...core].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0)
  return core + ((10 - (sum % 10)) % 10)
}

const isbn13Of = (info: VolumeInfo) =>
  info.industryIdentifiers?.map((i) => (i.type.startsWith('ISBN') ? toIsbn13(i.identifier) : null)).find((i) => i !== null) ?? null

// Google serves covers over http with a "page curl" effect; ask for https and a flat image
const coverOf = (info: VolumeInfo) => info.imageLinks?.thumbnail?.replace(/^http:/, 'https:').replace('&edge=curl', '') ?? null

const yearOf = (info: VolumeInfo) => {
  const year = info.publishedDate?.match(/^\d{4}/)?.[0]
  return year ? Number(year) : null
}

/** Descriptions come as HTML (<p>, <br>, <b>…): keep the text and paragraph breaks only. */
export const htmlToText = (html: string) =>
  html
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

export type SearchHit = BookSummary & { isbn13: string | null }

export function toSearchHit(v: z.infer<typeof volume>): SearchHit {
  return {
    id: `gb-${v.id}`,
    source: 'google',
    title: v.volumeInfo.title,
    authors: v.volumeInfo.authors?.slice(0, 5) ?? [],
    coverUrl: coverOf(v.volumeInfo),
    firstPublishYear: yearOf(v.volumeInfo),
    isbn13: isbn13Of(v.volumeInfo),
  }
}

export function toNewBook(v: z.infer<typeof volume>): NewBook {
  const info = v.volumeInfo
  return {
    source: 'google',
    externalId: v.id,
    title: info.title.slice(0, 300),
    authors: info.authors?.slice(0, 10) ?? [],
    coverUrl: coverOf(info),
    description: info.description ? htmlToText(info.description).slice(0, 5000) : '',
    // "Fiction / Fantasy / Epic" → "Fantasy / Epic" is still noisy; the last part is the most specific genre
    subjects: [...new Set((info.categories ?? []).map((c) => c.split(' / ').at(-1)!.trim()))].slice(0, 8),
    language: info.language ?? null,
    firstPublishYear: yearOf(info),
    pageCount: info.pageCount && info.pageCount > 0 && info.pageCount <= 20000 ? info.pageCount : null,
    isbn13: isbn13Of(info),
    publisher: info.publisher?.slice(0, 200) ?? null,
  }
}

const searchFields = 'items(id,volumeInfo(title,authors,publishedDate,industryIdentifiers,imageLinks/thumbnail))'

/**
 * Fallback search, used only when our DB and Open Library found little (see routes.ts): the free quota is
 * 1000 requests a day per project. Repeated queries are served from the in-memory and CDN caches.
 * shortcut: no shared daily counter across serverless instances; add one in Postgres if the quota starts running out.
 */
export async function searchGoogleBooks(query: string, apiKey: string): Promise<SearchHit[]> {
  const url = `${BASE}?q=${encodeURIComponent(query)}&maxResults=15&printType=books&fields=${searchFields}`
  const { items } = await fetchJson(url, z.object({ items: z.array(volume).optional() }), 6 * 60 * 60 * 1000, 5000, { 'X-Goog-Api-Key': apiKey })
  return (items ?? []).map(toSearchHit)
}

export async function fetchGoogleVolume(volumeId: string, apiKey: string): Promise<NewBook> {
  const v = await fetchJson(`${BASE}/${encodeURIComponent(volumeId)}`, volume, 24 * 60 * 60 * 1000, 5000, { 'X-Goog-Api-Key': apiKey })
  return toNewBook(v)
}
