import { beforeEach, describe, expect, it } from 'vitest'
import type { AuthResponse, BookDetails, Me, Profile, Review, UserLite } from '../src/shared/types.js'
import { createTestApp, json, refreshCookie, signUp } from './testApp.js'

type App = Awaited<ReturnType<typeof createTestApp>>['app']
type Auth = Record<string, string>
const send = (method: string, body: unknown, auth: Auth) => ({ ...json(body, auth), method })

describe('settings, private profiles, account changes', () => {
  let app: App
  let daria: Auth
  let max: Auth

  beforeEach(async () => {
    ;({ app } = await createTestApp())
    daria = (await signUp(app, 'daria')).auth
    max = (await signUp(app, 'max')).auth
  })

  const settings = (body: unknown, auth = daria) => app.request('/api/me/settings', send('PATCH', body, auth))

  it('saves settings and validates them', async () => {
    const me = (await (await settings({ yearlyGoal: 24, hideSpoilers: false, language: 'en', reminderHour: 21, timeZone: 'Europe/Kyiv' })).json()) as Me
    expect(me.settings).toMatchObject({ yearlyGoal: 24, hideSpoilers: false, language: 'en', reminderHour: 21, isPrivate: false })
    expect((await settings({ yearlyGoal: 0 })).status).toBe(400)
    expect((await settings({ reminderHour: 24 })).status).toBe(400)
    expect((await settings({ timeZone: 'Mars/Base' })).status).toBe(400)
    expect((await settings({ language: 'de' })).status).toBe(400)

    const appearance = { theme: 'dark', palette: 'custom', text: 'l', hues: { accent: 40, bg: 80, forest: 160, wood: 55 } }
    expect(((await (await settings({ appearance })).json()) as Me).settings.appearance).toEqual(appearance)
    expect((await settings({ appearance: { ...appearance, theme: 'neon' } })).status).toBe(400)
  })

  it('turns follows of a private profile into requests and hides its shelves and reviews', async () => {
    await settings({ isPrivate: true })
    const book = (await (await app.request('/api/books', json({ title: 'Тигролови', authors: ['Іван Багряний'], description: null, firstPublishYear: 1944, coverUrl: null }, daria))).json()) as BookDetails
    await app.request(`/api/books/${book.id}/review`, send('PUT', { body: 'Неймовірна пригода' }, daria))

    await app.request('/api/users/daria/follow', json({}, max))
    const asMax = async () => (await (await app.request('/api/users/daria', { headers: max })).json()) as Profile
    expect(await asMax()).toMatchObject({ isFollowing: false, requested: true, isPrivate: true, canSeeShelves: false, followersCount: 0 })
    expect((await app.request('/api/users/daria/shelf', { headers: max })).status).toBe(403)
    expect((await app.request('/api/users/daria/followers')).status).toBe(403)
    expect(await (await app.request(`/api/books/${book.id}/reviews`, { headers: max })).json()).toEqual([])

    // Daria sees the request and approves it
    expect(((await (await app.request('/api/me', { headers: daria })).json()) as Me).pendingRequests).toBe(1)
    expect(((await (await app.request('/api/me/requests', { headers: daria })).json()) as UserLite[]).map((u) => u.username)).toEqual(['max'])
    expect((await app.request('/api/me/requests/max', json({}, daria))).status).toBe(204)
    expect(await asMax()).toMatchObject({ isFollowing: true, requested: false, canSeeShelves: true, followersCount: 1 })
    expect((await app.request('/api/users/daria/shelf', { headers: max })).status).toBe(200)
    expect(((await (await app.request(`/api/books/${book.id}/reviews`, { headers: max })).json()) as Review[]).length).toBe(1)
    // Anonymous visitors still see nothing
    expect(await (await app.request(`/api/books/${book.id}/reviews`)).json()).toEqual([])
  })

  it('declines requests, and opening the profile approves the waiting ones', async () => {
    await settings({ isPrivate: true })
    const olena = (await signUp(app, 'olena')).auth
    await app.request('/api/users/daria/follow', json({}, max))
    await app.request('/api/users/daria/follow', json({}, olena))
    expect((await app.request('/api/me/requests/max', send('DELETE', {}, daria))).status).toBe(204)
    expect((await app.request('/api/me/requests/max', send('DELETE', {}, daria))).status).toBe(404)

    await settings({ isPrivate: false })
    const profile = (await (await app.request('/api/users/daria', { headers: olena })).json()) as Profile
    expect(profile).toMatchObject({ isFollowing: true, followersCount: 1 })
  })

  it('changes email and password only with the current password', async () => {
    expect((await app.request('/api/me/email', send('PATCH', { email: 'new@example.com', password: 'wrong-password' }, daria))).status).toBe(403)
    expect((await app.request('/api/me/email', send('PATCH', { email: 'max@example.com', password: 'cozy-reading-42' }, daria))).status).toBe(409)
    const me = (await (await app.request('/api/me/email', send('PATCH', { email: 'New@Example.com', password: 'cozy-reading-42' }, daria))).json()) as Me
    expect(me.email).toBe('new@example.com')

    expect((await app.request('/api/auth/password', json({ currentPassword: 'nope', newPassword: 'another-pass-9' }, daria))).status).toBe(403)
    const changed = await app.request('/api/auth/password', json({ currentPassword: 'cozy-reading-42', newPassword: 'another-pass-9' }, daria))
    expect(changed.status).toBe(200)
    expect(refreshCookie(changed)).toContain('nook_rt=')
    expect(((await changed.json()) as AuthResponse).user.email).toBe('new@example.com')

    const login = (password: string) => app.request('/api/auth/login', json({ email: 'new@example.com', password }))
    expect((await login('cozy-reading-42')).status).toBe(401)
    expect((await login('another-pass-9')).status).toBe(200)
  })
})
