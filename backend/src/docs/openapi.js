const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'WaterTracker API',
    version: '1.0.0',
    description:
      'REST API застосунку WaterTracker для обліку щоденного споживання води, керування профілем та перегляду статистики.',
  },
  servers: [
    {
      url: '/',
      description: 'Поточний сервер (локальний або задеплоєний)',
    },
  ],
  tags: [
    { name: 'Health', description: 'Перевірка стану сервера' },
    { name: 'Auth', description: 'Реєстрація, вхід та вихід користувача' },
    { name: 'Users', description: 'Профіль користувача, аватар та денна норма води' },
    { name: 'Water', description: 'Облік порцій води та статистика за день і місяць' },
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'token',
        description: 'JWT у httpOnly cookie `token` (встановлюється при signup/signin).',
      },
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT у заголовку `Authorization: Bearer <token>`.',
      },
    },
    schemas: {
      User: {
        type: 'object',
        required: ['email', 'name', 'gender', 'dailyNorma', 'avatarUrl'],
        properties: {
          email: { type: 'string', format: 'email', example: 'olena@example.com' },
          name: { type: 'string', nullable: true, maxLength: 32, example: 'Olena' },
          gender: { type: 'string', enum: ['female', 'male'], example: 'female' },
          dailyNorma: {
            type: 'integer',
            minimum: 1,
            maximum: 15000,
            description: 'Денна норма води в мілілітрах (мл)',
            example: 2000,
          },
          avatarUrl: {
            type: 'string',
            format: 'uri',
            nullable: true,
            example: 'https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg',
          },
        },
      },
      AuthRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'olena@example.com' },
          password: { type: 'string', minLength: 8, maxLength: 64, example: 'MySecret123' },
        },
      },
      AuthResponse: {
        type: 'object',
        required: ['token', 'user'],
        properties: {
          token: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example' },
          user: { $ref: '#/components/schemas/User' },
        },
      },
      AvatarResponse: {
        type: 'object',
        required: ['avatarUrl'],
        properties: {
          avatarUrl: {
            type: 'string',
            format: 'uri',
            example: 'https://res.cloudinary.com/demo/image/upload/v1700000000/avatar.jpg',
          },
        },
      },
      EditUserRequest: {
        type: 'object',
        minProperties: 1,
        description:
          'Усі поля опційні, але потрібно передати хоча б одне. Поля `oldPassword` і `password` передаються лише разом.',
        properties: {
          name: { type: 'string', maxLength: 32, example: 'Olena K.' },
          gender: { type: 'string', enum: ['female', 'male'], example: 'female' },
          email: { type: 'string', format: 'email', example: 'olena.new@example.com' },
          oldPassword: { type: 'string', minLength: 8, maxLength: 64, example: 'OldPass123' },
          password: { type: 'string', minLength: 8, maxLength: 64, example: 'NewPass123' },
        },
      },
      WaterRateRequest: {
        type: 'object',
        required: ['dailyNorma'],
        properties: {
          dailyNorma: {
            type: 'integer',
            minimum: 1,
            maximum: 15000,
            description: 'Денна норма води в мілілітрах (1..15000 мл)',
            example: 1800,
          },
        },
      },
      WaterRecord: {
        type: 'object',
        required: ['id', 'volume', 'time'],
        properties: {
          id: { type: 'string', format: 'uuid', example: 'a3b1f2c4-5678-4abc-9def-0123456789ab' },
          volume: {
            type: 'integer',
            minimum: 1,
            maximum: 5000,
            description: 'Об’єм порції в мілілітрах (мл)',
            example: 250,
          },
          time: { type: 'string', format: 'date-time', example: '2026-04-05T08:30:00.000Z' },
        },
      },
      CreateWaterRequest: {
        type: 'object',
        required: ['volume', 'time'],
        properties: {
          volume: { type: 'integer', minimum: 1, maximum: 5000, example: 250 },
          time: {
            type: 'string',
            format: 'date-time',
            description: 'Час у форматі ISO-8601 зі зміщенням',
            example: '2026-04-05T10:30:00+03:00',
          },
        },
      },
      UpdateWaterRequest: {
        type: 'object',
        minProperties: 1,
        description: 'Потрібно передати хоча б одне поле: `volume` або `time`.',
        properties: {
          volume: { type: 'integer', minimum: 1, maximum: 5000, example: 300 },
          time: { type: 'string', format: 'date-time', example: '2026-04-05T11:00:00+03:00' },
        },
      },
      TodayWater: {
        type: 'object',
        required: ['records', 'percentage'],
        properties: {
          records: {
            type: 'array',
            items: { $ref: '#/components/schemas/WaterRecord' },
          },
          percentage: {
            type: 'integer',
            description: 'Відсоток виконання денної норми (округлений, не обрізаний на 100)',
            example: 60,
          },
        },
      },
      MonthDay: {
        type: 'object',
        required: ['date', 'dailyNorma', 'percentage', 'servings'],
        properties: {
          date: { type: 'string', example: '5, April' },
          dailyNorma: { type: 'string', example: '1.8 L' },
          percentage: { type: 'string', example: '60%' },
          servings: { type: 'integer', minimum: 0, example: 6 },
        },
      },
      Message: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string' },
        },
      },
      Error: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string', example: 'Not authorized' },
          stack: {
            type: 'string',
            nullable: true,
            description: 'Стек викликів (у production повертається `null`)',
            example: null,
          },
        },
      },
    },
    responses: {
      ValidationError: {
        description: 'Помилка валідації вхідних даних',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { message: '"volume" must be at least 1 ml', stack: null },
          },
        },
      },
      Unauthorized: {
        description: 'Не авторизовано (відсутній або недійсний токен)',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { message: 'Not authorized', stack: null },
          },
        },
      },
      NotFound: {
        description: 'Запис не знайдено або він належить іншому користувачу',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { message: 'Water record not found', stack: null },
          },
        },
      },
      Conflict: {
        description: 'Конфлікт: email уже використовується',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { message: 'Email in use', stack: null },
          },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Перевірка працездатності сервера',
        description: 'Публічний маршрут для перевірки доступності API.',
        operationId: 'healthCheck',
        security: [],
        responses: {
          200: {
            description: 'Сервер працює',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['status', 'message'],
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    message: { type: 'string', example: 'Server is running' },
                  },
                },
                example: { status: 'ok', message: 'Server is running' },
              },
            },
          },
        },
      },
    },
    '/api/auth/signup': {
      post: {
        tags: ['Auth'],
        summary: 'Реєстрація нового користувача',
        description: 'Створює обліковий запис, повертає JWT та профіль, встановлює httpOnly cookie `token`.',
        operationId: 'signup',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AuthRequest' },
              example: { email: 'olena@example.com', password: 'MySecret123' },
            },
          },
        },
        responses: {
          201: {
            description: 'Користувача створено',
            headers: {
              'Set-Cookie': {
                schema: { type: 'string' },
                description: 'httpOnly cookie з JWT-токеном (`token=...`)',
              },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
                example: {
                  token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example',
                  user: {
                    email: 'olena@example.com',
                    name: null,
                    gender: 'female',
                    dailyNorma: 2000,
                    avatarUrl: null,
                  },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/api/auth/signin': {
      post: {
        tags: ['Auth'],
        summary: 'Вхід користувача',
        description: 'Автентифікує за email і паролем, повертає JWT і встановлює httpOnly cookie `token`.',
        operationId: 'signin',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AuthRequest' },
              example: { email: 'olena@example.com', password: 'MySecret123' },
            },
          },
        },
        responses: {
          200: {
            description: 'Успішний вхід',
            headers: {
              'Set-Cookie': {
                schema: { type: 'string' },
                description: 'httpOnly cookie з JWT-токеном (`token=...`)',
              },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
                example: {
                  token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example',
                  user: {
                    email: 'olena@example.com',
                    name: 'Olena',
                    gender: 'female',
                    dailyNorma: 2000,
                    avatarUrl: null,
                  },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          401: {
            description: 'Невірний email або пароль',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { message: 'Email or password is wrong', stack: null },
              },
            },
          },
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Вихід користувача',
        description: 'Очищає cookie `token` і анулює поточний токен у базі даних.',
        operationId: 'logout',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        responses: {
          204: { description: 'Успішний вихід (без тіла відповіді)' },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Запит на відновлення пароля',
        description:
          'Надсилає на email посилання `CLIENT_URL/reset-password?token=...` (дійсне `RESET_PASSWORD_TTL_MINUTES`, за замовчуванням 60 хв). ' +
          'Відповідь однакова незалежно від того, чи зареєстрований email. Повторний лист — не частіше ніж раз на хвилину. ' +
          'Без `BREVO_API_KEY` лист не надсилається, а в development посилання друкується в консоль сервера.',
        operationId: 'forgotPassword',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string', format: 'email' } },
              },
              example: { email: 'olena@example.com' },
            },
          },
        },
        responses: {
          200: {
            description: 'Запит прийнято',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Message' },
                example: { message: 'If an account with this email exists, we have sent a password reset link' },
              },
            },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          500: {
            description: 'Не вдалося надіслати лист',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { message: 'Failed to send the reset email. Please try again later.', stack: null },
              },
            },
          },
        },
      },
    },
    '/api/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Встановити новий пароль',
        description:
          'Змінює пароль за токеном з листа. Токен одноразовий; усі активні сесії користувача завершуються.',
        operationId: 'resetPassword',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'password'],
                properties: {
                  token: { type: 'string', pattern: '^[a-f0-9]{64}$', description: 'Токен з посилання в листі' },
                  password: { type: 'string', minLength: 8, maxLength: 64 },
                },
              },
              example: {
                token: '3f8a0c5e9b2d4f6a8c0e2b4d6f8a0c2e4b6d8f0a2c4e6b8d0f2a4c6e8b0d2f4a',
                password: 'MyNewSecret123',
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Пароль змінено',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Message' },
                example: { message: 'Password has been changed' },
              },
            },
          },
          400: {
            description: 'Помилка валідації або посилання недійсне/прострочене',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { message: 'Reset link is invalid or has expired', stack: null },
              },
            },
          },
        },
      },
    },
    '/api/users/current': {
      get: {
        tags: ['Users'],
        summary: 'Отримати профіль поточного користувача',
        description: 'Повертає публічні поля профілю авторизованого користувача.',
        operationId: 'getCurrentUser',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        responses: {
          200: {
            description: 'Дані користувача',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/User' },
                example: {
                  email: 'olena@example.com',
                  name: 'Olena',
                  gender: 'female',
                  dailyNorma: 2000,
                  avatarUrl: null,
                },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/users/avatar': {
      patch: {
        tags: ['Users'],
        summary: 'Оновити аватар користувача',
        description: 'Завантажує зображення (JPEG/PNG/WEBP/GIF, до 5 MB) у Cloudinary та зберігає URL.',
        operationId: 'updateAvatar',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['avatar'],
                properties: {
                  avatar: {
                    type: 'string',
                    format: 'binary',
                    description: 'Файл зображення (JPEG, PNG, WEBP або GIF, максимум 5 MB)',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Аватар оновлено',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AvatarResponse' },
                example: {
                  avatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1700000000/avatar.jpg',
                },
              },
            },
          },
          400: {
            description: 'Файл відсутній, непідтримуваний формат або перевищено розмір 5 MB',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { message: 'Only JPEG, PNG, WEBP or GIF images are allowed', stack: null },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          502: {
            description: 'Помилка завантаження у Cloudinary',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { message: 'Failed to upload avatar', stack: null },
              },
            },
          },
        },
      },
    },
    '/api/users/edit': {
      patch: {
        tags: ['Users'],
        summary: 'Оновити профіль користувача',
        description: 'Оновлює ім’я, стать, email або пароль (для зміни пароля потрібні `oldPassword` і `password`).',
        operationId: 'updateProfile',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/EditUserRequest' },
              example: { name: 'Olena K.', gender: 'female' },
            },
          },
        },
        responses: {
          200: {
            description: 'Профіль оновлено',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/User' },
                example: {
                  email: 'olena@example.com',
                  name: 'Olena K.',
                  gender: 'female',
                  dailyNorma: 2000,
                  avatarUrl: null,
                },
              },
            },
          },
          400: {
            description: 'Помилка валідації або невірний старий пароль',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { message: 'Outdated password is wrong', stack: null },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
          409: { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/api/users/water-rate': {
      patch: {
        tags: ['Users'],
        summary: 'Оновити денну норму води',
        description: 'Зберігає нову денну норму води користувача в мілілітрах (1..15000 мл).',
        operationId: 'updateWaterRate',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/WaterRateRequest' },
              example: { dailyNorma: 1800 },
            },
          },
        },
        responses: {
          200: {
            description: 'Денну норму оновлено',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/User' },
                example: {
                  email: 'olena@example.com',
                  name: 'Olena',
                  gender: 'female',
                  dailyNorma: 1800,
                  avatarUrl: null,
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/water/today': {
      get: {
        tags: ['Water'],
        summary: 'Отримати записи води за сьогодні',
        description: 'Повертає список порцій води за поточний день у часовому поясі `tz` та відсоток виконання норми.',
        operationId: 'getTodayWater',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        parameters: [
          {
            name: 'tz',
            in: 'query',
            required: false,
            description: 'IANA часовий пояс (за замовчуванням UTC)',
            schema: { type: 'string', default: 'UTC', example: 'Europe/Kyiv' },
          },
        ],
        responses: {
          200: {
            description: 'Записи та відсоток за сьогодні',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TodayWater' },
                example: {
                  records: [
                    {
                      id: 'a3b1f2c4-5678-4abc-9def-0123456789ab',
                      volume: 250,
                      time: '2026-04-05T08:30:00.000Z',
                    },
                  ],
                  percentage: 13,
                },
              },
            },
          },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/water/month': {
      get: {
        tags: ['Water'],
        summary: 'Отримати статистику споживання води за місяць',
        description: 'Повертає масив статистики для кожного дня вибраного місяця (28–31 елемент).',
        operationId: 'getMonthWater',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        parameters: [
          {
            name: 'month',
            in: 'query',
            required: false,
            description: 'Місяць у форматі YYYY-MM (за замовчуванням поточний місяць у `tz`)',
            schema: {
              type: 'string',
              pattern: '^\\d{4}-(0[1-9]|1[0-2])$',
              example: '2026-04',
            },
          },
          {
            name: 'tz',
            in: 'query',
            required: false,
            description: 'IANA часовий пояс (за замовчуванням UTC)',
            schema: { type: 'string', default: 'UTC', example: 'Europe/Kyiv' },
          },
        ],
        responses: {
          200: {
            description: 'Масив денної статистики за місяць',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/MonthDay' },
                },
                example: [
                  { date: '1, April', dailyNorma: '1.8 L', percentage: '0%', servings: 0 },
                  { date: '5, April', dailyNorma: '1.8 L', percentage: '60%', servings: 6 },
                ],
              },
            },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/water': {
      post: {
        tags: ['Water'],
        summary: 'Додати запис спожитої води',
        description: 'Створює новий запис спожитої порції води (1..5000 мл) із зазначенням часу.',
        operationId: 'addWater',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateWaterRequest' },
              example: { volume: 250, time: '2026-04-05T10:30:00+03:00' },
            },
          },
        },
        responses: {
          201: {
            description: 'Запис створено',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/WaterRecord' },
                example: {
                  id: 'a3b1f2c4-5678-4abc-9def-0123456789ab',
                  volume: 250,
                  time: '2026-04-05T07:30:00.000Z',
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/Unauthorized' },
        },
      },
    },
    '/api/water/{id}': {
      put: {
        tags: ['Water'],
        summary: 'Оновити запис спожитої води',
        description: 'Оновлює об’єм та/або час існуючого запису, що належить поточному користувачу.',
        operationId: 'updateWater',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'UUID запису води',
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateWaterRequest' },
              example: { volume: 300 },
            },
          },
        },
        responses: {
          200: {
            description: 'Запис оновлено',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/WaterRecord' },
                example: {
                  id: 'a3b1f2c4-5678-4abc-9def-0123456789ab',
                  volume: 300,
                  time: '2026-04-05T07:30:00.000Z',
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
      delete: {
        tags: ['Water'],
        summary: 'Видалити запис спожитої води',
        description: 'Видаляє запис води, що належить поточному користувачу.',
        operationId: 'deleteWater',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'UUID запису води',
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        responses: {
          204: { description: 'Запис видалено (без тіла відповіді)' },
          401: { $ref: '#/components/responses/Unauthorized' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
    },
  },
};

module.exports = openapiSpec;
