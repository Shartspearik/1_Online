# Koyeb Neon Duel — тестовая онлайн-игра

Это маленькая браузерная realtime-игра на Node.js + WebSocket. Подготовлена под Koyeb Free.

## Локальный запуск

```bat
npm install
set PORT=8080
npm start
```

Открыть:

```text
http://localhost:8080
```

## На Koyeb

1. Загрузи все файлы проекта в GitHub репозиторий.
2. Koyeb → Create Web Service → GitHub → выбери репозиторий.
3. Builder: Buildpack.
4. Instance: Free.
5. Run command: `npm start`.
6. Exposed port: можно оставить авто, код слушает `process.env.PORT`.
7. Deploy.

После деплоя Koyeb даст адрес вида:

```text
https://koyeb-neon-duel-username.koyeb.app
```

Оба игрока открывают одну ссылку и вводят одну комнату, например `test`.

## Для Яндекс Игр

Позже в Яндекс Игр надо добавить внешний хост Koyeb в разрешённые домены/CSP. В клиенте WebSocket подключается автоматически к текущему домену, если фронт и сервер находятся вместе на Koyeb. Если фронт будет на Яндексе, нужно будет указать отдельный WSS адрес сервера.
