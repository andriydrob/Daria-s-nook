import { describe, expect, it } from 'vitest'
import { mapCatalogRow, parseGutenbergAuthors } from '../src/books/gutenberg.js'
import { toPrefixQuery } from '../src/books/service.js'
import { csvToObjects, parseCsv } from '../src/lib/csv.js'

describe('csv parser', () => {
  it('handles quotes, escaped quotes and line breaks inside fields', () => {
    expect(parseCsv('a,"b, c","say ""hi""","two\nlines"\r\nx,y,z,w\n')).toEqual([
      ['a', 'b, c', 'say "hi"', 'two\nlines'],
      ['x', 'y', 'z', 'w'],
    ])
  })
})

describe('gutenberg catalog', () => {
  it('turns "Last, First, dates [Role]" into readable author names', () => {
    expect(parseGutenbergAuthors('Austen, Jane, 1775-1817; Thomson, Hugh, 1860-1920 [Illustrator]')).toEqual(['Jane Austen'])
    expect(parseGutenbergAuthors('Homer, 751? BCE-651? BCE')).toEqual(['Homer'])
    expect(parseGutenbergAuthors('Smith, John [Editor]')).toEqual(['John Smith']) // no author: fall back to editor
  })

  it('maps a catalog row to a book and skips non-text items', () => {
    const [text, audio] = csvToObjects(
      'Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves\n' +
        '1342,Text,1998-06-01,"Pride and Prejudice",en,"Austen, Jane, 1775-1817","England -- Fiction; Love stories",PR,\n' +
        '9999,Sound,2003-01-01,Some audio,en,,,,\n',
    )
    expect(mapCatalogRow(text!)).toMatchObject({
      source: 'gutenberg',
      externalId: '1342',
      title: 'Pride and Prejudice',
      authors: ['Jane Austen'],
      subjects: ['England -- Fiction', 'Love stories'],
      language: 'en',
      coverUrl: 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
    })
    expect(mapCatalogRow(audio!)).toBeNull()
  })
})

describe('search query', () => {
  it('builds a safe prefix query from any input', () => {
    expect(toPrefixQuery('War and Pea')).toBe('war:* & and:* & pea:*')
    expect(toPrefixQuery("Кобзар'); drop table books;--")).toBe('кобзар:* & drop:* & table:* & books:*')
    expect(toPrefixQuery('!!!')).toBeNull()
  })
})
