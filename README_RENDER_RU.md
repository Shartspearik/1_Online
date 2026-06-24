# Neon Duel — Render Free / Yandex Games test

Это браузерная онлайн-игра на Node.js + WebSocket. Подходит для теста через Render Free.

## Локальный запуск

```bat
npm install
npm start
```

Открыть:

```text
http://localhost:8080
```

## Render

Настройки Render:

- Type: Web Service
- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`
- Plan: Free
- Health Check Path: `/health`

После деплоя открыть:

```text
https://твое-имя.onrender.com
```

## Комната

Оба игрока открывают одну и ту же ссылку Render и вводят один код комнаты, например `test`.
