import { and, count, eq, ilike, or, sql } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { follows, userBooks, users, type User } from '../db/schema.js'
import { ApiError } from '../lib/errors.js'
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
    db.select({ n: count() }).from(follows).where(eq(follows.followeeId, user.id)),
    db.select({ n: count() }).from(follows).where(eq(follows.followerId, user.id)),
    viewerId
      ? db.select({ n: count() }).from(follows).where(and(eq(follows.followerId, viewerId), eq(follows.followeeId, user.id)))
      : [{ n: 0 }],
  ])

  return {
    user: toPublicUser(user),
    stats: stats ?? { read: 0, readThisYear: 0, reading: 0, wantToRead: 0 },
    followersCount: followers?.n ?? 0,
    followingCount: following?.n ?? 0,
    isMe: viewerId === user.id,
    isFollowing: (viewerFollows?.n ?? 0) > 0,
  }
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

export async function follow(db: Db, followerId: string, followee: User) {
  if (followerId === followee.id) throw new ApiError(400, 'cannot_follow_self', 'Підписатися на себе не вийде 🙂')
  // Following twice is not an error: the end state is the same
  await db.insert(follows).values({ followerId, followeeId: followee.id }).onConflictDoNothing()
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
    .where(eq(matchColumn, user.id))
    .orderBy(sql`${follows.createdAt} desc`)
    .limit(200)
}
