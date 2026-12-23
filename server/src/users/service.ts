import { and, count, eq, ilike, or, sql } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { follows, userBooks, users, type User } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
import { notifyFollow } from '../push/notify.js'
import type { PushConfig } from '../push/send.js'
import type { Profile, PublicUser, UserLite } from '../shared/types.js'

export const userLiteColumns = { id: users.id, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl }

export const toPublicUser = (u: User): PublicUser => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  bio: u.bio,
  avatarUrl: u.avatarUrl,
  createdAt: u.createdAt.toISOString(),
})

export async function findUserByUsername(db: Db, username: string): Promise<User> {
  const [user] = await db.select().from(users).where(eq(users.username, username.toLowerCase()))
  if (!user) throw new ApiError(404, 'user_not_found', 'Такого читача не знайшлося')
  return user
}

export async function getProfile(db: Db, user: User, viewerId: string | undefined): Promise<Profile> {
  // Postgres FILTER: several counts in one pass over the user's shelf
  const countWhere = (condition: ReturnType<typeof sql>) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number)
  const [[stats], [followers], [following], [viewerFollows]] = await Promise.all([
    db
      .select({
        read: countWhere(sql`${userBooks.status} = 'read'`),
        readThisYear: countWhere(
          sql`${userBooks.status} = 'read' and coalesce(${userBooks.finishedAt}, ${userBooks.updatedAt}::date) >= date_trunc('year', now())`,
        ),
        reading: countWhere(sql`${userBooks.status} = 'reading'`),
        wantToRead: countWhere(sql`${userBooks.status} = 'want_to_read'`),
      })
      .from(userBooks)
      .where(eq(userBooks.userId, user.id)),
    db.select({ n: count() }).from(follows).where(and(eq(follows.followeeId, user.id), eq(follows.accepted, true))),
    db.select({ n: count() }).from(follows).where(and(eq(follows.followerId, user.id), eq(follows.accepted, true))),
    viewerId
      ? db.select({ accepted: follows.accepted }).from(follows).where(and(eq(follows.followerId, viewerId), eq(follows.followeeId, user.id)))
      : [],
  ])
  const isMe = viewerId === user.id
  const isFollowing = viewerFollows?.accepted === true
  const canSeeShelves = !user.isPrivate || isMe || isFollowing

  return {
    user: toPublicUser(user),
    // A closed profile still shows its counts (like Instagram), not what's on the shelves
    stats: stats ?? { read: 0, readThisYear: 0, reading: 0, wantToRead: 0 },
    followersCount: followers?.n ?? 0,
    followingCount: following?.n ?? 0,
    isMe,
    isFollowing,
    requested: viewerFollows?.accepted === false,
    isPrivate: user.isPrivate,
    canSeeShelves,
  }
}

/** Whether `viewerId` may see this reader's shelves, follow lists and activity. */
export async function canSeeProfile(db: Db, user: User, viewerId: string | undefined) {
  if (!user.isPrivate || viewerId === user.id) return true
  if (!viewerId) return false
  const [row] = await db
    .select({ accepted: follows.accepted })
    .from(follows)
    .where(and(eq(follows.followerId, viewerId), eq(follows.followeeId, user.id)))
  return row?.accepted === true
}

export async function assertCanSeeProfile(db: Db, user: User, viewerId: string | undefined) {
  if (!(await canSeeProfile(db, user, viewerId))) throw new ApiError(403, 'private_profile', 'Це закритий профіль. Підпишись, щоб бачити полиці')
}

/** Follows that count: a request to a private profile isn't one until it's approved. */
export const acceptedFolloweesOf = (userId: string) =>
  and(eq(follows.followerId, userId), eq(follows.accepted, true))

/** For queries joined with `users`: a closed profile's content is seen only by its owner and approved followers. */
export const visibleTo = (viewerId: string | undefined) =>
  viewerId
    ? sql`(not ${users.isPrivate} or ${users.id} = ${viewerId} or exists(select 1 from ${follows} where ${follows.followerId} = ${viewerId} and ${follows.followeeId} = ${users.id} and ${follows.accepted}))`
    : sql`not ${users.isPrivate}`

export async function countPendingRequests(db: Db, userId: string) {
  const [row] = await db.select({ n: count() }).from(follows).where(and(eq(follows.followeeId, userId), eq(follows.accepted, false)))
  return row?.n ?? 0
}

export async function listRequests(db: Db, userId: string): Promise<UserLite[]> {
  return db
    .select(userLiteColumns)
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followerId))
    .where(and(eq(follows.followeeId, userId), eq(follows.accepted, false)))
    .orderBy(sql`${follows.createdAt} desc`)
    .limit(200)
}

export async function answerRequest(db: Db, push: PushConfig | null, userId: string, follower: User, approve: boolean) {
  const match = and(eq(follows.followerId, follower.id), eq(follows.followeeId, userId), eq(follows.accepted, false))
  const changed = approve
    ? await db.update(follows).set({ accepted: true }).where(match).returning({ id: follows.followerId })
    : await db.delete(follows).where(match).returning({ id: follows.followerId })
  if (!changed.length) throw new ApiError(404, 'request_not_found', 'Запит уже оброблено')
  if (approve) await notifyFollow(db, push, follower.id, userId, 'accepted')
}

/** Opening a closed profile approves everyone who was waiting: they asked, and it's public now anyway. */
export async function acceptAllRequests(db: Db, userId: string) {
  await db.update(follows).set({ accepted: true }).where(and(eq(follows.followeeId, userId), eq(follows.accepted, false)))
}

export async function searchUsers(db: Db, text: string): Promise<UserLite[]> {
  // Escape LIKE wildcards so "%" in the input is searched literally
  const pattern = `%${text.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`
  return db
    .select(userLiteColumns)
    .from(users)
    .where(or(ilike(users.username, pattern), ilike(users.displayName, pattern)))
    .orderBy(users.username)
    .limit(20)
}

export async function follow(db: Db, push: PushConfig | null, followerId: string, followee: User) {
  if (followerId === followee.id) throw new ApiError(400, 'cannot_follow_self', 'Підписатися на себе не вийде 🙂')
  // Following twice is not an error: the end state is the same. A private profile gets a request instead.
  const [created] = await db
    .insert(follows)
    .values({ followerId, followeeId: followee.id, accepted: !followee.isPrivate })
    .onConflictDoNothing()
    .returning({ accepted: follows.accepted })
  // Only a new follow notifies: tapping "follow" again must not ping anyone twice
  if (created) await notifyFollow(db, push, followee.id, followerId, created.accepted ? 'follow' : 'request')
}

export async function unfollow(db: Db, followerId: string, followee: User) {
  await db.delete(follows).where(and(eq(follows.followerId, followerId), eq(follows.followeeId, followee.id)))
}

// shortcut: first 200 only, add cursor pagination when someone gets popular
export async function listFollows(db: Db, user: User, direction: 'followers' | 'following'): Promise<UserLite[]> {
  const [matchColumn, otherColumn] =
    direction === 'followers' ? [follows.followeeId, follows.followerId] : [follows.followerId, follows.followeeId]
  return db
    .select(userLiteColumns)
    .from(follows)
    .innerJoin(users, eq(users.id, otherColumn))
    .where(and(eq(matchColumn, user.id), eq(follows.accepted, true)))
    .orderBy(sql`${follows.createdAt} desc`)
    .limit(200)
}
