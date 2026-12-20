// Imports the whole Project Gutenberg catalog (~75k books, metadata only) into the books table.
// Run: npm run import:gutenberg -w server   (safe to re-run: existing rows are updated, not duplicated)
import { sql } from 'drizzle-orm'
import { GUTENBERG_CATALOG_URL, mapCatalogRow, type NewBook } from '../books/gutenberg.js'
import { openDb } from '../db/local.js'
import { books } from '../db/schema.js'
import { csvToObjects } from '../lib/csv.js'

const BATCH = 500

console.log(`Downloading ${GUTENBERG_CATALOG_URL} ...`)
const res = await fetch(GUTENBERG_CATALOG_URL, { headers: { 'User-Agent': 'DariasNook/1.0 (catalog import)' } })
if (!res.ok) throw new Error(`Catalog download failed: ${res.status}`)

const rows = csvToObjects(await res.text())
const catalog = rows.map(mapCatalogRow).filter((b): b is NewBook => b !== null)
console.log(`Parsed ${catalog.length} text books out of ${rows.length} catalog rows`)

const db = await openDb(process.env.DATABASE_URL)
for (let i = 0; i < catalog.length; i += BATCH) {
  await db
    .insert(books)
    .values(catalog.slice(i, i + BATCH))
    .onConflictDoUpdate({
      target: [books.source, books.externalId],
      // Refresh catalog fields; keep descriptions we already fetched from Gutendex
      set: {
        title: sql`excluded.title`,
        authors: sql`excluded.authors`,
        subjects: sql`excluded.subjects`,
        language: sql`excluded.language`,
        coverUrl: sql`excluded.cover_url`,
      },
    })
  process.stdout.write(`\r${Math.min(i + BATCH, catalog.length)} / ${catalog.length}`)
}
console.log('\nDone')
process.exit(0)
