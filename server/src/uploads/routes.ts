import { Hono } from 'hono'
import type { AppConfig, AppEnv } from '../app.js'
import { authUserId } from '../auth/middleware.js'
import { parseBody } from '../lib/errors.js'
import { uploadRequestSchema } from '../shared/schemas.js'
import { createSignedUpload } from './storage.js'

export function uploadRoutes({ storage }: AppConfig) {
  return new Hono<AppEnv>().post('/sign', async (c) => {
    const userId = authUserId(c)
    const { bucket, contentType } = await parseBody(c, uploadRequestSchema)
    return c.json(await createSignedUpload(storage, bucket, userId, contentType))
  })
}
