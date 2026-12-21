import type { BookSummary } from '@shared/types'

const KEY = 'nook-scans'
const LIMIT = 20

export type ScannedBook = { isbn: string; at: string; book: BookSummary }

/** Recently scanned books, kept on this device only: it's a convenience list, not account data. */
export function readScans(): ScannedBook[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(value) ? (value as ScannedBook[]) : []
  } catch {
    return []
  }
}

export function rememberScan(isbn: string, book: BookSummary) {
  const scans = [{ isbn, at: new Date().toISOString(), book }, ...readScans().filter((s) => s.book.id !== book.id)].slice(0, LIMIT)
  localStorage.setItem(KEY, JSON.stringify(scans))
}
