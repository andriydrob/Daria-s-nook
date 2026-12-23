// Shared by server (request validation) and client (form validation): one set of rules and messages.
import { z } from 'zod'

const email = z.string().trim().toLowerCase().max(254).pipe(z.email({ error: 'Схоже, в email закралась помилка' }))

const password = z
  .string()
  .min(8, { error: 'Пароль має містити щонайменше 8 символів' })
  .max(128, { error: 'Пароль занадто довгий' })

const displayName = z.string().trim().min(1, { error: 'Як до тебе звертатись?' }).max(50, { error: 'До 50 символів' })

export const registerSchema = z.object({
  email,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.]{3,30}$/, { error: 'Від 3 до 30 символів: латинські літери, цифри, «_» або «.»' }),
  displayName,
  password,
})

export const loginSchema = z.object({
  email,
  password: z.string().min(1, { error: 'Введи пароль' }).max(128),
})

export const updateProfileSchema = z.object({
  displayName,
  bio: z.string().trim().max(300, { error: 'Біо до 300 символів' }),
  avatarUrl: z.url().nullable(),
})

export const PALETTES = ['terracotta', 'forest', 'lavender', 'sea', 'berry', 'custom'] as const
export const TEXT_SIZES = ['m', 'l', 'xl'] as const

const hue = z.number().int().min(0).max(360)

export const appearanceSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']),
  palette: z.enum(PALETTES),
  text: z.enum(TEXT_SIZES),
  hues: z.object({ accent: hue, bg: hue, forest: hue, wood: hue }),
})

export const settingsSchema = z
  .object({
    yearlyGoal: z.number().int().min(1, { error: 'Хоча б одна книжка' }).max(500, { error: 'До 500 книжок на рік' }).nullable(),
    hideSpoilers: z.boolean(),
    isPrivate: z.boolean(),
    language: z.enum(['uk', 'en']),
    timeZone: z.string().min(1).max(64),
    reminderHour: z.number().int().min(0).max(23).nullable(),
    notifyFriends: z.boolean(),
    notifyRecommendations: z.boolean(),
    appearance: appearanceSchema,
  })
  .partial()

export const changeEmailSchema = z.object({ email, password: z.string().min(1, { error: 'Введи пароль' }).max(128) })

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, { error: 'Введи поточний пароль' }).max(128),
  newPassword: password,
})

export const pushSubscriptionSchema = z.object({
  endpoint: z.url().max(1000).refine((u) => u.startsWith('https://'), { error: 'Потрібен https' }),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  /** The endpoint this app had before: a device that got a new one must not keep getting messages twice */
  replaces: z.url().max(1000).optional(),
})

export const deleteAccountSchema = z.object({ password: z.string().min(1, { error: 'Введи пароль' }) })

const isoDate = z.iso.date({ error: 'Дата у форматі РРРР-ММ-ДД' })

const pageNumber = z.number().int().min(0, { error: 'Сторінка не може бути від’ємною' }).max(20000, { error: 'Забагато сторінок' })

export const shelfEntrySchema = z
  .object({
    status: z.enum(['want_to_read', 'reading', 'read']),
    rating: z.number().int().min(1).max(5).nullable().optional(),
    // undefined = "not sent" (keep / auto-fill), null = "clear the date"
    startedAt: isoDate.nullable().optional(),
    finishedAt: isoDate.nullable().optional(),
    note: z.string().trim().max(2000, { error: 'Нотатка до 2000 символів' }).nullable().optional(),
    currentPage: pageNumber.nullable().optional(),
    totalPages: pageNumber.min(1, { error: 'Хоча б 1 сторінка' }).nullable().optional(),
  })
  // ISO dates compare correctly as strings
  .refine((v) => !v.startedAt || !v.finishedAt || v.finishedAt >= v.startedAt, {
    error: 'Дата завершення не може бути раніше за початок',
    path: ['finishedAt'],
  })

const currentYear = new Date().getFullYear()

export const bookInputSchema = z.object({
  title: z.string().trim().min(1, { error: 'Як називається книга?' }).max(300),
  authors: z
    .array(z.string().trim().min(1).max(100))
    .min(1, { error: 'Додай хоча б одного автора' })
    .max(10, { error: 'Не більше 10 авторів' }),
  description: z.string().trim().max(5000, { error: 'Опис до 5000 символів' }).nullable(),
  firstPublishYear: z.number().int().min(-3000).max(currentYear + 1, { error: 'Рік ще не настав' }).nullable(),
  pageCount: z.number().int().min(1, { error: 'Хоча б 1 сторінка' }).max(20000, { error: 'Забагато сторінок' }).nullish(),
  coverUrl: z.url().nullable(),
})

export const reviewSchema = z.object({
  body: z.string().trim().min(1, { error: 'Напиши кілька слів про книгу' }).max(5000, { error: 'Рецензія до 5000 символів' }),
  spoiler: z.boolean().default(false),
})

const postBody = z.string().trim().min(1, { error: 'Напиши хоч кілька слів' }).max(1000, { error: 'До 1000 символів' })
export const postSchema = z
  .object({
    body: z.string().trim().max(1000, { error: 'До 1000 символів' }),
    bookId: z.string().min(1).max(64).nullish(),
    imageUrl: z.url().max(500).nullish(),
  })
  .refine((p) => p.body || p.imageUrl, { error: 'Напиши щось або додай фото', path: ['body'] })
export const replySchema = z.object({ body: postBody })
// `id` is made by the app, so sending again after a lost answer can't create a second copy
// `postId` = a forwarded post, with or without text.
export const messageSchema = z
  .object({ id: z.uuid().optional(), body: z.string().trim().max(2000, { error: 'До 2000 символів' }).default(''), postId: z.uuid().optional() })
  .refine((m) => m.body || m.postId, { error: 'Напиши хоч кілька слів', path: ['body'] })

export const REPORT_REASONS = ['spam', 'abuse', 'explicit', 'other'] as const
/** About a post, or about a person when there's no postId. */
export const reportSchema = z
  .object({
    postId: z.uuid().optional(),
    username: z.string().min(1).max(30).optional(),
    reason: z.enum(REPORT_REASONS),
    details: z.string().trim().max(1000, { error: 'До 1000 символів' }).optional(),
  })
  .refine((r) => r.postId || r.username, { path: ['username'] })

export const noteSchema = z
  .object({
    body: z.string().trim().max(2000, { error: 'Нотатка до 2000 символів' }).nullish().transform((v) => v || null),
    imageUrl: z.url().max(500).nullish().transform((v) => v ?? null),
  })
  .refine((n) => n.body || n.imageUrl, { error: 'Напиши щось або додай фото', path: ['body'] })

export const finishSessionSchema = z.object({ endPage: pageNumber })
// `at` = when the reader tapped. The request reaches the server a moment later (seconds on a cold start),
// and using the arrival time would make the timer jump. The server only trusts it within a short window.
const tapTime = z.iso.datetime().optional()
export const startSessionSchema = z.object({ bookId: z.string().min(1).max(64), at: tapTime })
/** Optional body: older app versions send none. */
export const timerTapSchema = z.object({ at: tapTime }).optional()

export const uploadRequestSchema = z.object({
  bucket: z.enum(['avatars', 'covers', 'notes']),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp'], { error: 'Лише JPG, PNG або WebP' }),
})

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>
export type ShelfEntryInput = z.infer<typeof shelfEntrySchema>
export type MessageInput = z.input<typeof messageSchema>
export type PostInput = z.input<typeof postSchema>
export type ReportInput = z.input<typeof reportSchema>
export type BookInput = z.infer<typeof bookInputSchema>
