import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_FAILED_LOGINS } from '../src/auth/service.js'
import type { ApiErrorBody, AuthResponse, Me } from '../src/shared/types.js'
import { createTestApp, json, refreshCookie } from './testApp.js'

type App = Awaited<ReturnType<typeof createTestApp>>['app']

const daria = { email: 'Daria@Example.com', username: 'daria', displayName: 'Дарія', password: 'cozy-reading-42' }

describe('auth', () => {
  let app: App
  beforeEach(async () => {
    ;({ app } = await createTestApp())
  })

  const register = (body: object = daria) => app.request('/api/auth/register', json(body))

  it('registers a user, returns an access token and sets an httpOnly refresh cookie', async () => {
    const res = await register()
    expect(res.status).toBe(201)

    const body = (await res.json()) as AuthResponse
    expect(body.accessToken).toBeTruthy()
    expect(body.user).toMatchObject({ email: 'daria@example.com', username: 'daria' }) // email normalized
    expect(JSON.stringify(body)).not.toMatch(/password/i)
    expect(res.headers.get('set-cookie')).toMatch(/nook_rt=.+HttpOnly/)
  })

  it('rejects invalid input with per-field messages', async () => {
    const res = await register({ email: 'nope', username: 'Ab', displayName: '', password: '123' })
    expect(res.status).toBe(400)
    const { error } = (await res.json()) as ApiErrorBody
    expect(Object.keys(error.fields ?? {}).sort()).toEqual(['displayName', 'email', 'password', 'username'])
  })

  it('rejects a duplicate email or username with 409', async () => {
    await register()
    const res = await register({ ...daria, email: 'DARIA@example.com' })
    expect(res.status).toBe(409)
    const { error } = (await res.json()) as ApiErrorBody
    expect(error.fields).toHaveProperty('email')
    expect(error.fields).toHaveProperty('username')
  })

  it('logs in with the right password and returns 401 for a wrong one', async () => {
    await register()
    expect((await app.request('/api/auth/login', json({ email: daria.email, password: daria.password }))).status).toBe(200)

    const wrong = await app.request('/api/auth/login', json({ email: daria.email, password: 'wrong-password' }))
    expect(wrong.status).toBe(401)
  })

  it(`blocks login after ${MAX_FAILED_LOGINS} failed attempts`, async () => {
    await register()
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await app.request('/api/auth/login', json({ email: daria.email, password: 'wrong-password' }))
    }
    // Even the correct password is refused until the window passes
    const res = await app.request('/api/auth/login', json({ email: daria.email, password: daria.password }))
    expect(res.status).toBe(429)
  })

  it('protects /me with the access token', async () => {
    const { accessToken } = (await (await register()).json()) as AuthResponse

    expect((await app.request('/api/me')).status).toBe(401)
    expect((await app.request('/api/me', { headers: { Authorization: 'Bearer forged.token.value' } })).status).toBe(401)

    const res = await app.request('/api/me', { headers: { Authorization: `Bearer ${accessToken}` } })
    expect(res.status).toBe(200)
    expect(((await res.json()) as Me).username).toBe('daria')
  })

  it('rotates the refresh token and revokes every session when an old token is reused', async () => {
    const refresh = (cookie: string) => app.request('/api/auth/refresh', { method: 'POST', headers: { Cookie: cookie } })
    const first = refreshCookie(await register())

    const refreshed = await refresh(first)
    expect(refreshed.status).toBe(200)
    const second = refreshCookie(refreshed)
    expect(second).not.toBe(first)
    // The successor was used: now a replay of the old token looks like theft
    const third = refreshCookie(await refresh(second))

    expect((await refresh(first)).status).toBe(401)
    expect((await refresh(third)).status).toBe(401) // every session is revoked
  })

  it('survives a lost refresh answer: the old token works again while its successor is unused', async () => {
    const refresh = (cookie: string) => app.request('/api/auth/refresh', { method: 'POST', headers: { Cookie: cookie } })
    const first = refreshCookie(await register())
    const lost = refreshCookie(await refresh(first)) // the phone never received this one

    const retry = await refresh(first)
    expect(retry.status).toBe(200)
    // The phone never had the dropped token, so whoever presents it stole it: every session ends
    expect((await refresh(lost)).status).toBe(401)
    expect((await refresh(refreshCookie(retry))).status).toBe(401)
  })

  it('survives a refresh that is cut off mid-request (the page reloads while rotating)', async () => {
    const refresh = (cookie: string) => app.request('/api/auth/refresh', { method: 'POST', headers: { Cookie: cookie } })
    const first = refreshCookie(await register())
    // Both start from the same cookie at the same time, as when a reload interrupts the first request
    const [a, b] = await Promise.all([refresh(first), refresh(first)])
    expect([a.status, b.status]).toEqual([200, 200])
    expect((await refresh(refreshCookie(b))).status).toBe(200)
  })

  it('logout revokes the refresh token', async () => {
    const cookie = refreshCookie(await register())
    expect((await app.request('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie } })).status).toBe(204)
    expect((await app.request('/api/auth/refresh', { method: 'POST', headers: { Cookie: cookie } })).status).toBe(401)
  })

  it('returns JSON errors for unknown routes and malformed bodies', async () => {
    expect((await app.request('/api/nope')).status).toBe(404)
    const res = await app.request('/api/auth/login', { method: 'POST', body: '{oops', headers: { 'Content-Type': 'application/json' } })
    expect(res.status).toBe(400)
  })
})
