RENDER FRANKFURT VERSION

В этой версии в render.yaml добавлено:

region: frankfurt

Важно: Render не переносит уже созданный сервис между регионами.
Нужно создать НОВЫЙ Web Service из этого репозитория/Blueprint, а старый Oregon потом можно удалить.

Если создаешь вручную через New -> Web Service, выбери Region: Frankfurt.
Если используешь Blueprint/render.yaml, он должен взять frankfurt из файла.

Проверка после запуска:
https://твой-сервис.onrender.com/health

Комната для теста:
test
