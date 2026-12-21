import { and, desc, eq } from 'drizzle-orm'
import { resolveBook } from '../books/service.js'
import type { Db } from '../db/client.js'
import { bookNotes } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
import type { BookNote } from '../shared/types.js'
import { deleteUpload, isOwnUpload, type StorageConfig } from '../uploads/storage.js'

const toNote = (n: typeof bookNotes.$inferSelect): BookNote => ({ id: n.id, body: n.body, imageUrl: n.imageUrl, createdAt: n.createdAt.toISOString() })

/** The reader's own notes on a book, newest first. Nobody else can see them. */
export async function listNotes(db: Db, userId: string, bookRef: string): Promise<BookNote[]> {
  const book = await resolveBook(db, bookRef, false)
  const rows = await db
    .select()
    .from(bookNotes)
    .where(and(eq(bookNotes.userId, userId), eq(bookNotes.bookId, book.id)))
    .orderBy(desc(bookNotes.createdAt))
  return rows.map(toNote)
}

type NoteInput = { body: string | null; imageUrl: string | null }

export async function addNote(db: Db, storage: StorageConfig | null, userId: string, bookRef: string, input: NoteInput): Promise<BookNote> {
  // Only photos this reader uploaded: a note can't point at someone else's file or another site
  if (input.imageUrl && !isOwnUpload(storage, 'notes', userId, input.imageUrl)) {
    throw new ApiError(400, 'validation_error', 'Це фото не завантажене через Nook', { imageUrl: 'Невідоме фото' })
  }
  const book = await resolveBook(db, bookRef, false)
  const [note] = await db.insert(bookNotes).values({ userId, bookId: book.id, ...input }).returning()
  return toNote(note!)
}

export async function deleteNote(db: Db, storage: StorageConfig | null, userId: string, noteId: string) {
  const [note] = /^[0-9a-f-]{36}$/.test(noteId)
    ? await db.delete(bookNotes).where(and(eq(bookNotes.id, noteId), eq(bookNotes.userId, userId))).returning()
    : []
  if (!note) throw new ApiError(404, 'note_not_found', 'Нотатку не знайдено')
  await deleteUpload(storage, 'notes', userId, note.imageUrl)
}
