# 💧 WaterTracker

Командний семестровий вебпроєкт для відстеження щоденного споживання води.

## 🎯 Мета проєкту

Застосунок допомагає користувачам контролювати водний баланс: встановлювати денну норму, додавати записи про випиту воду та переглядати статистику.

## 🛠 Tech Stack

### Frontend
- **React 18** + **Vite** — швидка збірка та HMR
- **Tailwind CSS** — utility-first стилізація з кастомними breakpoints (320px / 768px / 1440px)
- **React Router DOM** — клієнтська маршрутизація
- **Axios** — HTTP-клієнт

### Backend
- **Node.js** + **Express** — REST API сервер
- **PostgreSQL (Neon)** + **Prisma** — serverless база даних та ORM
- **JWT** — аутентифікація
- **Swagger UI (`swagger-ui-express`)** — інтерактивна документація OpenAPI 3.0.3
- **Jest** + **Supertest** — тестування

## 📁 Структура проєкту

```
water-tracker-app/
├── frontend/          # React + Vite застосунок
├── backend/           # Node.js + Express API
├── .gitignore
└── README.md
```

## 🚀 Запуск

### Backend

```bash
cd backend
cp .env.example .env   # заповни змінні оточення
npm install
npm run dev            # development з nodemon
```

#### Тести та локальна тестова БД

Тести (`cd backend && npm test`) запускаються **однією командою** із перевіркою покриття (`>= 70%` statements, branches, functions, lines). Для захисту від випадкового запису в production/Neon БД у `backend/__tests__/setup/env.js` діє fail-closed перевірка: тести вимагають файл `backend/.env.test` із `DATABASE_URL` на `localhost` або `127.0.0.1` (наприклад, локальний Postgres у Docker на порту `5433` з застосованими `npx prisma migrate deploy`).

### Frontend

```bash
cd frontend
npm install
npm run dev            # Vite dev server
```

## 🔑 Архітектурні домовленості

- **Аутентифікація**: JWT (access token + refresh token)
- **Branching**: GitHub Flow — `main` + feature branches
- **Commit convention**: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`
- **Code review**: мінімум 1 approve перед merge

## 🔐 Автентифікація

JWT видається при signup/signin і передається у httpOnly cookie `token` (вимога ТЗ), а також у тілі відповіді.
Захищені маршрути читають токен з cookie, а за його відсутності — із заголовка `Authorization: Bearer <token>` (сумісність із клієнтом).
Logout очищає cookie і анулює токен у БД. Налаштування cookie/CORS: `CLIENT_URL`, `COOKIE_SECURE`, `COOKIE_SAME_SITE`.
На клієнті підтвердження виходу (`UserLogoutModal`) при успіху (204) або 401 очищає локальний стан і перенаправляє на `/signin`. При мережевій помилці або 5xx локальна сесія не очищається, бо серверна сесія могла лишитись активною, а модалка залишається відкритою для повторної спроби.

## 📊 Місячна статистика (`GET /api/water/month`)

Ендпоінт `GET /api/water/month?month=YYYY-MM&tz=<IANA>` виконує один запит до БД за діапазоном `[початок місяця, початок наступного місяця)` у UTC відповідно до переданого `tz` і групує записи по локальних днях на бекенді. Оскільки історія змін денної норми в БД не зберігається, для всіх днів місяця використовується поточне значення `User.dailyNorma`.

## 📚 Документація API

- **Локально:** `http://localhost:5000/api/docs` (порт береться зі змінної `PORT`, за замовчуванням `5000`)
- **Production (деплой):** `https://<backend-host>/api/docs` *(URL буде додано після деплою)*
- **Сира OpenAPI-специфікація (JSON):** `/api/docs.json` (також налаштовано redirect `GET /api-docs` → `/api/docs`)

**Як авторизуватись у Swagger UI:**
1. Виконайте `POST /api/auth/signup` або `POST /api/auth/signin` та скопіюйте `token` із тіла відповіді.
2. Натисніть кнопку **Authorize** у верхній частині Swagger UI, оберіть `bearerAuth` і вставте скопійований токен.
3. Схема `cookieAuth` (httpOnly cookie `token`) працює автоматично лише за умови однакового origin із сервером.

## 👥 Розподіл ролей

Проєкт розрахований на команду з 2 осіб. Усі учасники беруть участь у написанні коду (Fullstack підхід) із закріпленими зонами відповідальності:

| Учасник | Технічні обов'язки | Організаційна роль |
| :--- | :--- | :--- |
| **Денис Ужвенко** | Backend (API, аутентифікація, БД), DevOps (деплой, CI/CD), Smoke-тести | Team Lead (архітектурні рішення, фінальний рев'ю) |
| **Дмитро Мінков** | Frontend (інтерфейс, адаптивна верстка, роутинг, клієнтський стан), QA | GitHub Projects Owner (ведення таск-дошки, контроль спринтів) |