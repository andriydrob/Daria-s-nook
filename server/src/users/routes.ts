import { and, eq, isNotNull } from 'drizzle-orm'
import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { verifyPassword } from '../auth/passwords.js'
import { clearRefreshCookie } from '../auth/routes.js'
import { toMe } from '../auth/service.js'
import { bookNotes, users } from '../db/schema.js'
import { ApiError, parseBody } from '../lib/errors.js'
import { deleteAccountSchema, updateProfileSchema } from '../shared/schemas.js'
import { listShelf, parseSort, parseStatus } from '../shelf/service.js'
import { deleteUpload, isOwnUpload } from '../uploads/storage.js'
import { findUserByUsername, follow, getProfile, listFollows, searchUsers, unfollow } from './service.js'

export function userRoutes({ db, storage }: AppConfig) {
  const loadMe = async (userId: string) => {
    const [user] = await db.select().from(users).where(eq(users.id, userId))
    if (!user) throw new ApiError(401, 'unauthorized', 'Потрібно увійти')
    return user
  }

  return (
    new Hono<AppEnv>()
      // ── The signed-in user ──
      .get('/me', async (c) => c.json(toMe(await loadMe(authUserId(c)))))
      .patch('/me', async (c) => {
        const me = await loadMe(authUserId(c))
        const input = await parseBody(c, updateProfileSchema)
        if (input.avatarUrl && input.avatarUrl !== me.avatarUrl && !isOwnUpload(storage, 'avatars', me.id, input.avatarUrl)) {
          throw new ApiError(400, 'validation_error', 'Аватар треба завантажити через застосунок', { avatarUrl: 'Невірне посилання' })
        }
        const [updated] = await db.update(users).set(input).where(eq(users.id, me.id)).returning()
        if (me.avatarUrl !== input.avatarUrl) await deleteUpload(storage, 'avatars', me.id, me.avatarUrl)
        return c.json(toMe(updated!))
      })
      // Account deletion (App Store requirement). Password re-check so a stolen session alone can't do it.
      .delete('/me', async (c) => {
        const me = await loadMe(authUserId(c))
        const { password } = await parseBody(c, deleteAccountSchema)
        if (!(await verifyPassword(me.passwordHash, password))) {
          throw new ApiError(403, 'wrong_password', 'Пароль не підходить', { password: 'Пароль не підходить' })
        }
        // Foreign keys cascade: shelves, reviews, likes, follows, activities and sessions go with the user.
        // Books the user added stay for others who shelved them (created_by becomes null).
        const notePhotos = await db
          .select({ url: bookNotes.imageUrl })
          .from(bookNotes)
          .where(and(eq(bookNotes.userId, me.id), isNotNull(bookNotes.imageUrl)))
        await db.delete(users).where(eq(users.id, me.id))
        await deleteUpload(storage, 'avatars', me.id, me.avatarUrl)
        await Promise.all(notePhotos.map((n) => deleteUpload(storage, 'notes', me.id, n.url)))
        clearRefreshCookie(c)
        return c.body(null, 204)
      })

      // ── Other readers (public) ──
      .get('/users', async (c) => {
        const q = (c.req.query('q') ?? '').trim().slice(0, 50)
        return c.json(q.length < 2 ? [] : await searchUsers(db, q))
      })
      .get('/users/:username', async (c) => {
        const user = await findUserByUsername(db, c.req.param('username'))
        return c.json(await getProfile(db, user, c.var.userId))
      })
      .get('/users/:username/shelf', async (c) => {
        const user = await findUserByUsername(db, c.req.param('username'))
        // Notes are private: they are only returned on the owner's own /shelf
        const items = await listShelf(db, user.id, { status: parseStatus(c.req.query('status')), sort: parseSort(c.req.query('sort')) })
        return c.json(items.map((item) => ({ ...item, note: null })))
      })
      .get('/users/:username/followers', async (c) => c.json(await listFollows(db, await findUserByUsername(db, c.req.param('username')), 'followers')))
      .get('/users/:username/following', async (c) => c.json(await listFollows(db, await findUserByUsername(db, c.req.param('username')), 'following')))
      .post('/users/:username/follow', async (c) => {
        await follow(db, authUserId(c), await findUserByUsername(db, c.req.param('username')))
        return c.body(null, 204)
      })
      .delete('/users/:username/follow', async (c) => {
        await unfollow(db, authUserId(c), await findUserByUsername(db, c.req.param('username')))
        return c.body(null, 204)
      })
  )
}
