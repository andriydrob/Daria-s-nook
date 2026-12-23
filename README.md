# Daria's Nook

Затишна книжкова соцмережа у вигляді PWA, яка відчувається як нативна мобільна апка:
полиці зі статусами, оцінки, рецензії, підписки та стрічка активності друзів.

**Книги:** уся бібліотека [Project Gutenberg](https://www.gutenberg.org) (~78 тис. книг, імпорт офіційного каталогу),
пошук наживо в [Open Library](https://openlibrary.org) і, як запасний варіант, у [Google Books](https://books.google.com),
а також книги, які читачі додають самі. Книга з Open Library чи Google потрапляє в нашу базу лише тоді, коли її хтось
відкрив або поставив на полицю: база росте разом із тим, що люди справді читають. Самих текстів у застосунку немає, лише метадані.

| Джерело | Як використовується | Ліцензія даних |
|---|---|---|
| Project Gutenberg | імпорт каталогу, анотації з Gutendex | каталог вільний для використання |
| Open Library | пошук і картка книги на вимогу | CC0 |
| Google Books API | запасний пошук, коли знайдено менше 8 книг; зберігаємо лише відкриті книги | [Terms of Service](https://developers.google.com/books/terms): без масового завантаження |

## Стек

```
client/    React 19 + TypeScript + Vite + Tailwind CSS 4 + React Router + TanStack Query + vite-plugin-pwa
server/    API на TypeScript: Hono + Drizzle ORM + PostgreSQL (Supabase), zod, jose (JWT), argon2
  src/shared/  zod-схеми й типи відповідей: спільні для сервера і клієнта (аліас @shared)
  drizzle/     SQL-міграції
api/       точка входу Vercel Function: весь /api/* обробляє один Hono-застосунок
```

### Архітектурні рішення, які варто знати

- **Один домен.** Фронтенд і API живуть на одному домені Vercel (в dev: проксі Vite). Тому refresh-токен лежить в
  httpOnly cookie з `SameSite=Lax`, CORS не потрібен, а CSRF-атаки на cookie блокуються браузером.
- **Токени.** Access JWT (15 хв) тільки в пам'яті; refresh-токен (30 днів) з ротацією: кожне оновлення видає новий,
  а повторне використання старого вважається крадіжкою і відкликає всі сесії. У БД лише SHA-256 хеші токенів.
- **Безпека даних.** Паролі хешуються через argon2id; хеш ніколи не виходить за межі сервера (`toMe` / `toPublicUser`).
  Кожен ендпоінт бере id користувача з токена, а не з URL. Rate limiting входу зберігається в Postgres (serverless не має спільної пам'яті).
  RLS увімкнено на всіх таблицях, щоб публічний REST API Supabase нічого не віддавав.
- **Фото.** Сервер видає одноразове підписане посилання Supabase Storage у папку користувача; браузер стискає
  зображення до 512 px (WebP) і вантажить файл напряму. Розмір (2 МБ) і тип обмежені налаштуваннями бакета.
- **Пошук.** Postgres full-text (`tsvector` з GIN-індексом, префіксний пошук «на льоту») + Open Library паралельно,
  з кешем у пам'яті та CDN-кешем (`Cache-Control: s-maxage`). Анотації Gutenberg тягнуться окремим запитом з Gutendex,
  бо цей API буває дуже повільним.
- **Стрічка.** «Друзі»: дописи й книжкові новини разом, keyset-пагінація за `(created_at, id)`, швидко на будь-якій глибині і без дублів.
  «Для тебе»: дописи всіх, оцінка = (вподобання + відповіді + книга з моєї полиці) / вік.
- **Повідомлення.** Перше повідомлення і є запитом; далі писати можна, коли його приймуть. Відхилення відправнику не показується.
  Нові повідомлення підтягуються опитуванням раз на 5 с.
- **Блокування і скарги.** Блокування діє в обидва боки: умова `notBlocked` / `visibleTo` у `server/src/users/service.ts`, новий запит із чужим
  вмістом має її містити. Скарги лежать у таблиці `reports` (Supabase → Table Editor); опрацював — постав `resolved_at`.
- **Офлайн.** Service worker кешує оболонку застосунку, останні відповіді API (полиці, профілі, книги) і обкладинки.

## Локальний запуск

```bash
npm install
npm run dev:server      # API на http://localhost:5080/api
npm run dev:client      # застосунок на http://localhost:5173
```

Без `.env` сервер сам піднімає вбудований Postgres (PGlite) у `server/.pglite`, тож усе працює одразу.
Щоб наповнити базу каталогом Gutenberg (зупини dev-сервер: PGlite дозволяє лише один процес):

```bash
npm run import:gutenberg -w server
```

Локальний тестовий акаунт, якщо створюєш його через форму: `demo@example.com` / `cozy-reading-42`.

### Із Supabase

1. Створи проєкт у [Supabase](https://supabase.com), скопіюй `.env.example` → `.env` і заповни значення.
2. ```bash
   npm run db:migrate -w server        # таблиці, індекси, RLS
   npm run setup:storage -w server     # бакети avatars і covers (публічні, 2 МБ, jpg/png/webp)
   npm run import:gutenberg -w server  # каталог Gutenberg
   ```

### Команди

| Команда | Що робить |
|---|---|
| `npm test` | 28 API-тестів сервера (на PGlite, справжній Postgres у пам'яті) і тести клієнта (Vitest + Testing Library) |
| `npm run build` | збірка клієнта з перевіркою типів |
| `npm run lint -w client` | oxlint |
| `npm run db:generate -w server` | нова міграція після зміни `server/src/db/schema.ts` |
| `npm run icons -w client` | PNG-іконки 180/192/512 з `client/public/icon.svg` |

## Деплой на Vercel

Весь проєкт (фронтенд і API) розгортається як **один** проєкт Vercel; налаштування в `vercel.json`.

1. Підготуй Supabase (кроки вище), використовуючи `DIRECT_URL` для міграцій. Нові міграції застосовуй **до** пушу:
   деплой їх не запускає.
2. Імпортуй репозиторій у Vercel. Root Directory залиш коренем репозиторію: `vercel.json` сам задає збірку
   (`npm run build -w client`), папку `client/dist` і переадресацію `/api/*` у функцію `api/index.ts`.
3. У Project Settings → Environment Variables додай:

   | Змінна | Значення |
   |---|---|
   | `DATABASE_URL` | рядок Supabase **transaction pooler** (порт 6543) |
   | `JWT_SECRET` | випадковий рядок від 32 символів |
   | `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | service role key (лише на сервері, ніколи в клієнті) |
   | `GOOGLE_BOOKS_API_KEY` | необов'язково: ключ Books API для запасного пошуку |

4. Deploy. Перевірка: `https://<домен>/api/health` → `{"status":"ok"}`.

## Тестування на телефоні локально

PWA-функції (service worker, встановлення) потребують https. Найпростіше: тимчасовий тунель.

```bash
npm run build && npx vite preview -w client --host   # http://localhost:4173, /api проксіюється на :5080
cloudflared tunnel --url http://localhost:4173       # видасть https://….trycloudflare.com
```

## Доступність і UX

Семантична розмітка й нативні елементи (`<dialog>` для шторок, radio для зірок і перемикачів), видимі фокус-стани,
зони натискання від 44 px, `prefers-reduced-motion`, safe-area для вирізу й home-індикатора, світла і темна теми
з контрастом від 4.5:1, скелетони замість спінерів, pull-to-refresh, переходи між екранами через View Transitions API.
