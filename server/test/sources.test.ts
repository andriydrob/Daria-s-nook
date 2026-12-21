import { describe, expect, it } from 'vitest'
import { htmlToText, toIsbn13, toNewBook, toSearchHit } from '../src/books/googleBooks.js'
import { mergeSearchResults } from '../src/books/service.js'
import type { BookSummary } from '../src/shared/types.js'

describe('toIsbn13', () => {
  it('keeps ISBN-13 and converts ISBN-10 with a new check digit', () => {
    expect(toIsbn13('978-0-7475-3269-9')).toBe('9780747532699')
    expect(toIsbn13('0747532699')).toBe('9780747532699')
    expect(toIsbn13('080442957X')).toBe('9780804429573')
  })
  it('rejects anything that is not an ISBN', () => {
    expect(toIsbn13('132')).toBeNull()
    expect(toIsbn13('UOM:39015012345678')).toBeNull()
  })
})

const volume = {
  id: 'zyTCAlFPjgYC',
  volumeInfo: {
    title: 'Гаррі Поттер і філософський камінь',
    authors: ['Дж. К. Ролінґ'],
    publisher: 'А-ба-ба-га-ла-ма-га',
    publishedDate: '2002-05-01',
    description: '<p>Перша книга про <b>Гаррі</b> &amp; друзів.</p><p>Друга частина</p>',
    industryIdentifiers: [{ type: 'ISBN_10', identifier: '9667047393' }, { type: 'OTHER', identifier: 'x' }],
    pageCount: 320,
    categories: ['Juvenile Fiction / Fantasy & Magic'],
    imageLinks: { thumbnail: 'http://books.google.com/books/content?id=zyTCAlFPjgYC&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api' },
    language: 'uk',
  },
}

describe('Google Books mapping', () => {
  it('maps a volume to a search hit with an https cover and ISBN-13', () => {
    const hit = toSearchHit(volume)
    expect(hit).toMatchObject({ id: 'gb-zyTCAlFPjgYC', source: 'google', firstPublishYear: 2002, isbn13: '9789667047399' })
    expect(hit.coverUrl).toMatch(/^https:/)
    expect(hit.coverUrl).not.toContain('edge=curl')
  })
  it('keeps only plain text from HTML descriptions and the specific genre', () => {
    const book = toNewBook(volume)
    expect(book.description).toBe('Перша книга про Гаррі & друзів.\nДруга частина')
    expect(book).toMatchObject({ pageCount: 320, publisher: 'А-ба-ба-га-ла-ма-га', subjects: ['Fantasy & Magic'], language: 'uk' })
  })
  it('strips any tag, including scripts', () => {
    expect(htmlToText('a<script>x</script>b<img src=x onerror=alert(1)>')).toBe('axb')
  })
})

describe('mergeSearchResults', () => {
  const book = (id: string, title: string, author: string, isbn13: string | null = null): BookSummary & { isbn13: string | null } =>
    ({ id, source: 'openlibrary', title, authors: [author], coverUrl: null, firstPublishYear: null, isbn13 })

  it('keeps the first source and drops later duplicates by ISBN or by title + first author', () => {
    const merged = mergeSearchResults([
      [book('local-1', 'Dune', 'Frank Herbert', '9780441013593')],
      [book('ol-1', 'Dune!', 'frank herbert'), book('ol-2', 'Dune Messiah', 'Frank Herbert')],
      [book('gb-1', 'Dune (40th anniversary)', 'F. Herbert', '9780441013593'), book('gb-2', 'Emma', 'Jane Austen')],
    ])
    expect(merged.map((b) => b.id)).toEqual(['local-1', 'ol-2', 'gb-2'])
    expect(merged[0]).not.toHaveProperty('isbn13') // internal field never reaches the client
  })
})
