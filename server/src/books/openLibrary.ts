import { z } from 'zod'
import { fetchJson } from '../lib/fetchJson.js'
import type { BookSummary } from '../shared/types.js'
import { toIsbn13 } from './googleBooks.js'
import type { NewBook } from './gutenberg.js'

const BASE = 'https://openlibrary.org'

export const openLibraryCoverUrl = (coverId: number | undefined) => (coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null)
export const openLibraryPageUrl = (workId: string) => `${BASE}/works/${workId}`

/** Open Library work keys look like "OL45883W"; anything else is rejected before calling their API. */
export const isWorkId = (id: string) => /^OL\d+W$/.test(id)

const searchResponse = z.object({
  docs: z.array(
    z.object({
      key: z.string(), // "/works/OL45883W"
      title: z.string(),
      author_name: z.array(z.string()).optional(),
      cover_i: z.number().optional(),
      first_publish_year: z.number().optional(),
    }),
  ),
})

export async function searchOpenLibrary(query: string): Promise<BookSummary[]> {
  const url = `${BASE}/search.json?q=${encodeURIComponent(query)}&fields=key,title,author_name,cover_i,first_publish_year&limit=15`
  const { docs } = await fetchJson(url, searchResponse)
  return docs
    .map((d) => ({ ...d, workId: d.key.replace('/works/', '') }))
    .filter((d) => isWorkId(d.workId))
    .map((d) => ({
      id: `ol-${d.workId}`,
      source: 'openlibrary' as const,
      title: d.title,
      authors: d.author_name?.slice(0, 5) ?? [],
      coverUrl: openLibraryCoverUrl(d.cover_i),
      firstPublishYear: d.first_publish_year ?? null,
    }))
}

/** Work key of the edition with this ISBN (scanned barcode), or null. */
export async function findOpenLibraryWorkByIsbn(isbn13: string): Promise<string | null> {
  const { docs } = await fetchJson(`${BASE}/search.json?q=isbn:${isbn13}&fields=key,title&limit=1`, searchResponse)
  const workId = docs[0]?.key.replace('/works/', '')
  return workId && isWorkId(workId) ? workId : null
}

const workResponse = z.object({
  title: z.string(),
  // Open Library returns either a plain string or { type, value }
  description: z.union([z.string(), z.object({ value: z.string() })]).optional(),
  covers: z.array(z.number()).optional(),
  subjects: z.array(z.string()).optional(),
  first_publish_date: z.string().optional(),
  authors: z.array(z.object({ author: z.object({ key: z.string() }) })).optional(),
})
const authorResponse = z.object({ name: z.string() })

// A work has many editions; the search index summarizes them (median page count, all ISBNs and publishers)
const editionsSummary = z.object({
  docs: z.array(
    z.object({
      number_of_pages_median: z.number().optional(),
      isbn: z.array(z.string()).optional(),
      publisher: z.array(z.string()).optional(),
    }),
  ),
})

async function fetchEditionsSummary(workId: string) {
  const url = `${BASE}/search.json?q=key:/works/${workId}&fields=number_of_pages_median,isbn,publisher&limit=1`
  const doc = (await fetchJson(url, editionsSummary).catch(() => null))?.docs[0]
  const pages = doc?.number_of_pages_median
  return {
    pageCount: pages && pages > 0 && pages <= 20000 ? Math.round(pages) : null,
    isbn13: doc?.isbn?.map(toIsbn13).find((i) => i !== null) ?? null,
    publisher: doc?.publisher?.[0]?.slice(0, 200) ?? null,
  }
}

/** Full work data for saving into our books table. */
export async function fetchOpenLibraryWork(workId: string): Promise<NewBook> {
  const work = await fetchJson(`${BASE}/works/${workId}.json`, workResponse)
  const authorKeys = (work.authors ?? []).slice(0, 3).map((a) => a.author.key)
  const [editions, ...authors] = await Promise.all([
    fetchEditionsSummary(workId),
    ...authorKeys.map((key) => fetchJson(`${BASE}${key}.json`, authorResponse).then((a) => a.name).catch(() => null)),
  ])
  const description = typeof work.description === 'string' ? work.description : work.description?.value
  const year = work.first_publish_date?.match(/\d{4}/)?.[0]

  return {
    source: 'openlibrary',
    externalId: workId,
    title: work.title.slice(0, 300),
    authors: authors.filter((a): a is string => a !== null),
    coverUrl: openLibraryCoverUrl(work.covers?.find((c) => c > 0)),
    description: description?.trim() ?? '',
    subjects: (work.subjects ?? []).slice(0, 8),
    firstPublishYear: year ? Number(year) : null,
    ...editions,
  }
}
