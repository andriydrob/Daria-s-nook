import { and, eq, isNotNull } from 'drizzle-orm'
import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { verifyPassword } from '../auth/passwords.js'
import { clearRefreshCookie } from '../auth/routes.js'
import { toMe } from '../auth/service.js'
import { bookNotes, posts, users } from '../db/schema.js'
import { ApiError, parseBody } from '../lib/errors.js'
import { checkTimeZone } from '../reading/service.js'
import { changeEmailSchema, deleteAccountSchema, settingsSchema, updateProfileSchema } from '../shared/schemas.js'
import { listShelf, parseSort, parseStatus } from '../shelf/service.js'
import { deleteUpload, isOwnUpload } from '../uploads/storage.js'
import {
  acceptAllRequests,
  answerRequest,
  assertCanSeeProfile,
  countPendingRequests,
  findUserByUsername,
  follow,
  getProfile,
  listFollows,
  listRequests,
  searchUsers,
  unfollow,
} from './service.js'

export function userRoutes({ db, storage, push }: AppConfig) {
  const loadMe = async (userId: string) => {
    const [user] = await db.select().from(users).where(eq(users.id, userId))
    if (!user) throw new ApiError(401, 'unauthorized', 'Потрібно увійти')
    return user
  }

  return (
    new Hono<AppEnv>()
      // ── The signed-in user ──
      .get('/me', async (c) => {
        const me = await loadMe(authUserId(c))
        return c.json(toMe(me, await countPendingRequests(db, me.id)))
      })
      .patch('/me/settings', async (c) => {
        const me = await loadMe(authUserId(c))
        const input = await parseBody(c, settingsSchema)
        if (input.timeZone) checkTimeZone(input.timeZone)
        const [updated] = await db.update(users).set(input).where(eq(users.id, me.id)).returning()
        if (me.isPrivate && input.isPrivate === false) await acceptAllRequests(db, me.id)
        return c.json(toMe(updated!, await countPendingRequests(db, me.id)))
      })
      // Password re-check: a session left open on someone else's phone mustn't be enough to take the account
      .patch('/me/email', async (c) => {
        const me = await loadMe(authUserId(c))
        const { email, password } = await parseBody(c, changeEmailSchema)
        if (!(await verifyPassword(me.passwordHash, password))) {
          throw new ApiError(403, 'wrong_password', 'Пароль не підходить', { password: 'Пароль не підходить' })
        }
        const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email))
        if (taken && taken.id !== me.id) throw new ApiError(409, 'already_exists', 'Цей email уже зареєстрований', { email: 'Цей email уже зареєстрований' })
        const [updated] = await db.update(users).set({ email }).where(eq(users.id, me.id)).returning()
        return c.json(toMe(updated!, await countPendingRequests(db, me.id)))
      })
      .get('/me/requests', async (c) => c.json(await listRequests(db, authUserId(c))))
      .post('/me/requests/:username', async (c) => {
        await answerRequest(db, push, authUserId(c), await findUserByUsername(db, c.req.param('username')), true)
        return c.body(null, 204)
      })
      .delete('/me/requests/:username', async (c) => {
        await answerRequest(db, push, authUserId(c), await findUserByUsername(db, c.req.param('username')), false)
        return c.body(null, 204)
      })
      .patch('/me', async (c) => {
        const me = await loadMe(authUserId(c))
        const input = await parseBody(c, updateProfileSchema)
        if (input.avatarUrl && input.avatarUrl !== me.avatarUrl && !isOwnUpload(storage, 'avatars', me.id, input.avatarUrl)) {
          throw new ApiError(400, 'validation_error', 'Аватар треба завантажити через застосунок', { avatarUrl: 'Невірне посилання' })
        }
        const [updated] = await db.update(users).set(input).where(eq(users.id, me.id)).returning()
        if (me.avatarUrl !== input.avatarUrl) await deleteUpload(storage, 'avatars', me.id, me.avatarUrl)
        return c.json(toMe(updated!, await countPendingRequests(db, me.id)))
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
        const postPhotos = await db.select({ url: posts.imageUrl }).from(posts).where(and(eq(posts.userId, me.id), isNotNull(posts.imageUrl)))
        await db.delete(users).where(eq(users.id, me.id))
        await deleteUpload(storage, 'avatars', me.id, me.avatarUrl)
        await Promise.all([...notePhotos, ...postPhotos].map((n) => deleteUpload(storage, 'notes', me.id, n.url)))
        clearRefreshCookie(c)
        return c.body(null, 204)
      })

      // ── Other readers (public) ──
      .get('/users', async (c) => {
        const q = (c.req.query('q') ?? '').trim().slice(0, 50)
        return c.json(q.length < 2 ? [] : await searchUsers(db, q, c.var.userId))
      })
      .get('/users/:username', async (c) => {
        const user = await findUserByUsername(db, c.req.param('username'), c.var.userId)
        return c.json(await getProfile(db, user, c.var.userId))
      })
      .get('/users/:username/shelf', async (c) => {
        const user = await findUserByUsername(db, c.req.param('username'), c.var.userId)
        await assertCanSeeProfile(db, user, c.var.userId)
        // Notes are private: they are only returned on the owner's own /shelf
        const items = await listShelf(db, user.id, { status: parseStatus(c.req.query('status')), sort: parseSort(c.req.query('sort')) })
        return c.json(items.map((item) => ({ ...item, note: null })))
      })
      .get('/users/:username/:direction{followers|following}', async (c) => {
        const user = await findUserByUsername(db, c.req.param('username'), c.var.userId)
        await assertCanSeeProfile(db, user, c.var.userId)
        return c.json(await listFollows(db, user, c.req.param('direction') as 'followers' | 'following', c.var.userId))
      })
      .post('/users/:username/follow', async (c) => {
        await follow(db, push, authUserId(c), await findUserByUsername(db, c.req.param('username'), c.var.userId))
        return c.body(null, 204)
      })
      .delete('/users/:username/follow', async (c) => {
        await unfollow(db, authUserId(c), await findUserByUsername(db, c.req.param('username'), c.var.userId))
        return c.body(null, 204)
      })
  )
}
