# 💧 WaterTracker

Командний семестровий вебпроєкт для обліку щоденного споживання води, налаштування денної норми та перегляду статистики за день і місяць.

## 🌐 Продуктові посилання (Production)

- **Вебзастосунок (Frontend):** <https://project-ae9p0.vercel.app/>
- **API та Swagger UI:** <https://water-tracker-api-3bys.onrender.com/api/docs/>
- **OpenAPI JSON:** <https://water-tracker-api-3bys.onrender.com/api/docs.json>

---

## 🛠 Актуальний технологічний стек

### Frontend (`frontend/`)
- **React 19** + **Vite 8** (`@vitejs/plugin-react`)
- **Tailwind CSS 3** — utility-first стилізація з брейкпоінтами `320px` / `768px` / `1440px`
- **React Router DOM v7** (`BrowserRouter`) — клієнтська маршрутизація
- **Zustand** — керування станом (сесія, вода, місячна статистика, глобальний Loader)
- **Axios** — HTTP-клієнт (Bearer-токен у заголовку `Authorization`)
- **React Hook Form** + **Yup** — валідація форм
- **React Hot Toast** — сповіщення про помилки й події

### Backend (`backend/`)
- **Node.js (>= 22.12.0)** + **Express 5**
- **PostgreSQL (Neon)** + **Prisma ORM 6** — реляційна БД та типізований ORM
- **JWT (`jsonwebtoken`)** + **bcryptjs** — аутентифікація (токен у тілі відповіді та `httpOnly` cookie `token`)
- **Joi** — валідація тіла та query-параметрів
- **Multer** + **Cloudinary** — завантаження аватарів користувачів
- **Swagger UI (`swagger-ui-express`)** — документація OpenAPI 3.0.3 (`/api/docs`)
- **Jest 30** + **Supertest** — юніт- та інтеграційні тести (поріг покриття ≥ 70%)

---

## ⚙️ Вимоги до середовища

- **Node.js:** `>= 22.12.0` (вимога Vite 8)
- **npm:** `>= 10`
- **PostgreSQL:** `16+` (локально у Docker або віддалений Neon для production)

---

## 🚀 Локальний запуск

### 1. Backend

```bash
cd backend
cp .env.example .env   # заповніть змінні оточення
npm ci
npx prisma migrate deploy
npm run dev            # development з nodemon на порту PORT (дефолт 5000)
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env.local   # перевірте VITE_API_URL=http://localhost:5000/api
npm ci
npm run dev                  # Vite dev server на http://localhost:5173
```

---

## 🔧 Змінні середовища (без секретів)

### Backend (`backend/.env`)

| Змінна | Приклад (локально) | Production (Render) | Опис |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | `development` | `production` | Режим роботи сервера |
| `PORT` | `5000` | `10000` *(задає хостинг)* | Порт HTTP-сервера |
| `DATABASE_URL` | `postgresql://USER:PASSWORD@localhost:5432/DB` | `postgresql://...sslmode=require` | Рядок підключення PostgreSQL |
| `JWT_SECRET` | `replace_with_long_random_secret` | *згенерувати криптостійкий ключ* | Секрет підпису JWT (обов'язковий у prod) |
| `JWT_EXPIRES_IN` | `23h` | `23h` | Час життя JWT |
| `CLIENT_URL` | `http://localhost:5173` | `https://<frontend-host>` | Точний origin фронтенду (без `/` в кінці) |
| `COOKIE_SECURE` | `false` | `true` | Обов'язково `true` для HTTPS |
| `COOKIE_SAME_SITE` | `lax` | `none` *(для cross-site)* або `lax` | Політика `SameSite` cookie |
| `CLOUDINARY_CLOUD_NAME` | `your_cloud_name` | *із панелі Cloudinary* | Ім'я хмарного сховища аватарів |
| `CLOUDINARY_API_KEY` | `your_api_key` | *із панелі Cloudinary* | API-ключ Cloudinary |
| `CLOUDINARY_API_SECRET` | `your_api_secret` | *із панелі Cloudinary* | Секрет Cloudinary |
| `BREVO_API_KEY` | *порожньо* (посилання друкується в консоль) | *із панелі Brevo → SMTP & API → API Keys* | Ключ Brevo HTTP API для листів відновлення пароля |
| `MAIL_FROM_EMAIL` | *порожньо* | *email, підтверджений у Brevo як Sender* | Адреса відправника листів |
| `MAIL_FROM_NAME` | `Tracker of water` | `Tracker of water` | Ім'я відправника |
| `RESET_PASSWORD_TTL_MINUTES` | `60` | `60` | Час дії посилання для відновлення пароля (хв) |

### Frontend (`frontend/.env.local` / Vercel Build Env)

| Змінна | Приклад (локально) | Production (Vercel) | Опис |
| :--- | :--- | :--- | :--- |
| `VITE_API_URL` | `http://localhost:5000/api` | `https://<backend-host>/api` | Базовий URL API (вшивається у збірку) |

---

## 🧪 Тести та ізольована тестова БД

Тести (`cd backend && npm test`) запускаються **однією командою** послідовно (`--runInBand`) із перевіркою покриття (`>= 70%` statements, branches, functions, lines).

Для захисту від випадкового запису в production/Neon БД у `backend/__tests__/setup/env.js` діє fail-closed перевірка: тести вимагають файл `backend/.env.test` із `DATABASE_URL` виключно на `localhost` або `127.0.0.1`:

```bash
# 1. Підняти ізольований Postgres (наприклад у Docker)
docker run --name wt-test-pg -e POSTGRES_USER=wt_test -e POSTGRES_PASSWORD=wt_test -e POSTGRES_DB=wt_test -p 5433:5432 -d postgres:16

# 2. Створити backend/.env.test (ігнорується Git)
cat << 'EOF' > backend/.env.test
DATABASE_URL="postgresql://wt_test:wt_test@localhost:5433/wt_test"
JWT_SECRET="test_jwt_secret_only"
EOF

# 3. Застосувати міграції до тестової БД та запустити тести
cd backend
DATABASE_URL="postgresql://wt_test:wt_test@localhost:5433/wt_test" npx prisma migrate deploy
npm test
```

---

## ☁️ Production-деплой (Render + Vercel + Neon)

1. **PostgreSQL (Neon):**
   - Окрема БД/гілка для production.
   - Перед релізом виконати міграції вручну з `backend/`: `npx prisma migrate deploy` (у Render Free немає штатного `preDeployCommand`). Не використовувати `migrate dev`, `migrate reset`, `db push` чи `seed` у production.
2. **Backend (Render Web Service):**
   - Root Directory: `backend` (описано також у кореневому `render.yaml`)
   - Build Command: як у `render.yaml`. `npm ci --include=dev` генерує Prisma Client через `postinstall`, потім `npm prune --omit=dev --omit=optional --ignore-scripts --no-audit` прибирає Prisma CLI та непотрібні залежності. Збірка перевіряє, що CLI відсутній і Prisma Client завантажується.
   - Міграції виконуються окремо з підготовленого середовища, де є Prisma CLI. Під час збірки та запуску Render міграції не виконуються.
   - Start Command: `npm start`
   - Health Check Path: `/api/health`
   - Змінні середовища: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN=23h`, `CLIENT_URL=https://<frontend-host>`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`, `CLOUDINARY_*`.
   - *Примітка щодо Render Free:* сервіс засинає після 15 хв неактивності (перший запит після простою може тривати ~30–60 с).
3. **Frontend (Vercel):**
   - Root Directory: `frontend`
   - Build Command: `npm ci && npm run build`
   - Output Directory: `dist`
   - Environment Variable: `VITE_API_URL=https://<backend-host>/api`
   - SPA fallback для `BrowserRouter` налаштований у `frontend/vercel.json`.

---

## 🔐 Автентифікація

- JWT видається при `/api/auth/signup` та `/api/auth/signin`, передається у `httpOnly` cookie `token` і в тілі відповіді (`{ token, user }`).
- SPA додає заголовок `Authorization: Bearer <token>` до кожного запиту через Axios-інтерсептор (не залежить від third-party cookies у cross-site деплої).
- `POST /api/auth/logout` очищає cookie і анулює токен у БД. На клієнті `UserLogoutModal` при `204` або `401` очищає локальний стан і перенаправляє на `/signin`, а при мережевій помилці/5xx залишає сесію для повторної спроби.

---

## 📊 Місячна статистика (`GET /api/water/month`)

Ендпоінт `GET /api/water/month?month=YYYY-MM&tz=<IANA>` виконує один запит до БД за діапазоном `[початок місяця, початок наступного місяця)` у UTC відповідно до `tz` і групує записи по локальних днях на бекенді. Оскільки історія змін денної норми в БД не зберігається, для всіх днів використовується поточне значення `User.dailyNorma`.

---

## 🔑 Відновлення пароля (`Forgot your password?`)

1. `POST /api/auth/forgot-password { email }` — створює одноразовий токен (у БД зберігається лише його SHA-256 хеш) і надсилає лист із посиланням `CLIENT_URL/reset-password?token=...`.
   - Відповідь завжди однакова (`200`): для незареєстрованого email, під час паузи між листами і навіть якщо пошта не спрацювала. Збій пошти лише логується, а токен анулюється.
   - Повторний лист — не частіше ніж раз на хвилину (`resetPasswordSentAt`). Перевірка й запис атомарні, тож паралельні запити не надішлять кілька листів.
   - Новий запит анулює попереднє посилання.
2. `POST /api/auth/reset-password { token, password }` — встановлює новий пароль, анулює токен і завершує всі активні сесії. Токен перевіряється й гаситься одним атомарним `UPDATE`, тому одне посилання спрацьовує рівно один раз, навіть за паралельних запитів.

Листи надсилаються через **Brevo HTTP API**, а не SMTP, бо Render Free блокує вихідні SMTP-порти. Локально без `BREVO_API_KEY` лист не надсилається, а посилання друкується в консоль бекенду.

## 📚 Документація API

- **Локально:** `http://localhost:5000/api/docs` (порт береться з `PORT`, за замовчуванням `5000`)
- **Production:** <https://water-tracker-api-3bys.onrender.com/api/docs/>
- **Сира OpenAPI-специфікація (JSON):** `/api/docs.json` (налаштовано також `302` redirect `GET /api-docs` → `/api/docs`)

**Як авторизуватись у Swagger UI:**
1. Виконайте `POST /api/auth/signup` або `POST /api/auth/signin` та скопіюйте `token` із тіла відповіді.
2. Натисніть **Authorize**, оберіть `bearerAuth` і вставте токен.

---

## 👥 Розподіл ролей

| Учасник | Технічні обов'язки | Організаційна роль |
| :--- | :--- | :--- |
| **Денис Ужвенко** | Backend (API, аутентифікація, БД), DevOps (деплой, CI/CD), Smoke-тести | Team Lead (архітектурні рішення, фінальний рев'ю) |
| **Дмитро Мінков** | Frontend (інтерфейс, адаптивна верстка, роутинг, клієнтський стан), QA | GitHub Projects Owner (ведення таск-дошки, контроль спринтів) |
