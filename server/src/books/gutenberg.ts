import { z } from 'zod'
import type { books } from '../db/schema.js'
import { fetchJson } from '../lib/fetchJson.js'

export type NewBook = typeof books.$inferInsert

/** Official bulk catalog (Project Gutenberg asks to use feeds instead of crawling the site). */
export const GUTENBERG_CATALOG_URL = 'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv'

export const gutenbergCoverUrl = (id: string) => `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`
export const gutenbergPageUrl = (id: string) => `https://www.gutenberg.org/ebooks/${id}`

/**
 * "Austen, Jane, 1775-1817; Shelley, Mary [Editor]" → ["Jane Austen"].
 * Authors first; editors/translators only if there is no author at all.
 */
export function parseGutenbergAuthors(raw: string): string[] {
  const entries = raw
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry) => {
      const role = entry.match(/\[(.+?)\]/)?.[1]
      // Parts with digits are life dates ("1775-1817", "751? BCE-651? BCE")
      const parts = entry
        .replace(/\[.+?\]/g, '')
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p && !/\d/.test(p))
      const [last, first] = parts
      const name = first ? `${first} ${last}` : (last ?? '')
      return { name, isAuthor: !role || role === 'Author' }
    })
    .filter((e) => e.name)

  const authors = entries.filter((e) => e.isAuthor)
  return [...new Set((authors.length ? authors : entries).map((e) => e.name))]
}

/** Maps one row of pg_catalog.csv to a book, or null for non-text items (audio books, images...). */
export function mapCatalogRow(row: Record<string, string>): NewBook | null {
  const id = row['Text#']?.trim()
  const title = row.Title?.replace(/\s*[\r\n]+\s*/g, ': ').trim()
  if (row.Type !== 'Text' || !id || !title) return null

  return {
    source: 'gutenberg',
    externalId: id,
    title: title.slice(0, 300),
    authors: parseGutenbergAuthors(row.Authors ?? ''),
    coverUrl: gutenbergCoverUrl(id),
    subjects: [...new Set((row.Subjects ?? '').split(';').map((s) => s.trim()).filter(Boolean))].slice(0, 8),
    language: row.Language?.split(';')[0]?.trim() || null,
    // The catalog only has the ebook release date, not the original publication year
    firstPublishYear: null,
  }
}

const gutendexBook = z.object({ summaries: z.array(z.string()).optional() })

/** Short summary from Gutendex (the JSON API for Project Gutenberg). '' when there is none. */
export async function fetchGutenbergSummary(id: string): Promise<string> {
  const data = await fetchJson(`https://gutendex.com/books/${encodeURIComponent(id)}`, gutendexBook, undefined, 15_000)
  return data.summaries?.[0]?.trim() ?? ''
}
