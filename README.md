# harness-console

Target-репозиторий harness; задачи и надзор — в `harness-core` (target:console).

## Разработка

Vite-приложение (React + TypeScript) с входом через GitHub OAuth, base path
`/harness-console/`. После deploy-workflow страница доступна на
https://free-autonomy-harness.github.io/harness-console/

```bash
npm ci                  # установка строго по package-lock.json
npm run typecheck       # tsc --noEmit
npm test                # vitest run (однократный прогон)
npm run test:coverage   # vitest run --coverage (провайдер @vitest/coverage-v8)
npm run build           # production-сборка в dist/
npm run preview         # vite preview (учитывает base path)
```

Браузерный smoke против `vite preview` выполняется внешним verifier-ом
харнеса (`@playwright/test` есть в devDependencies).

## Вход через GitHub OAuth

Вход без паролей: authorization code flow GitHub, без локальных аккаунтов.
Сессия привязана к неизменяемому GitHub user id; личная хроника и права
владельца ключуются по нему (логин может смениться — данные не теряются).

Поток:

1. Страница входа сохраняет одноразовый `state` (sessionStorage) и
   перенаправляет на `https://github.com/login/oauth/authorize` с
   `client_id`, `redirect_uri` и `scope=read:user`.
2. GitHub возвращает `?code=...&state=...` на адрес консоли (callback).
   Параметры сразу стираются из URL, `state` проверяется на совпадение и
   одноразовость.
3. `code` обменивается на access token **только через серверный
   exchange-прокси**: `client_secret` в браузер не попадает и в клиентском
   коде не хранится.
4. Токеном запрашивается `GET https://api.github.com/user`, создаётся сессия
   (user id, логин, имя, аватар, scope) и сохраняется в localStorage этого
   браузера. Выход удаляет сессию.

### Настройка (один раз, оператором)

1. Создайте GitHub OAuth App: Settings → Developer settings → OAuth Apps.
2. Callback URL: `https://free-autonomy-harness.github.io/harness-console/`
   (для локальной разработки — `http://localhost:<port>/harness-console/`).
3. Разверните exchange-прокси, держащий `GITHUB_CLIENT_SECRET` на сервере.
   Контракт: `POST <proxy>` с JSON `{"code": "...", "redirect_uri": "..."}`,
   ответ — JSON `{"access_token": "...", "scope": "read:user"}` либо
   `{"error": "...", "error_description": "..."}`. Прокси обязан проверять
   origin и одноразовость кода и не логировать коды и токены.
4. На странице входа консоли введите `client_id` и URL прокси — значения
   сохраняются в localStorage браузера (это публичные данные, не секреты).

Минимальный пример прокси (Cloudflare Worker; секреты только в env воркера):

```js
export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': 'https://free-autonomy-harness.github.io',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return new Response('method not allowed', { status: 405, headers: cors });
    }
    const { code, redirect_uri } = await request.json();
    const github = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri,
      }),
    });
    return new Response(await github.text(), {
      status: github.status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  },
};
```

### Безопасность

- Запрашивается минимальный scope `read:user`; доступ к репозиториям не нужен.
- `client_secret` и другие секреты в клиентский бандл не встраиваются
  (проверка `no-client-secrets` в CI харнеса).
- Access token сессии хранится в localStorage — компромисс полностью
  статического приложения (Pages без бэкенда). Для чувствительных данных
  сервер должен сам выполнять OAuth-обмен и выпускать HttpOnly session
  cookie; модули `src/auth/` изолируют логику и рассчитаны на такую замену.
- Хроника хранится локально по ключу `chronicle:<github user id>`: два
  пользователя на одном браузере не видят записи друг друга, правка доступна
  только владельцу сессии. Серверную авторизацию в продакшене нужно
  проверять по серверной сессии, а не по присланному клиентом id.

### Проверки

Юнит-тесты Vitest покрывают: генерацию и одноразовость `state`, сборку
authorize URL без секретов, отказ при поддельном `state` и при
`access_denied`, обмен кода через прокси (JSON и form-encoded), блокировку
повторного использования `code`, создание сессии по профилю, изоляцию
хроники между user id и права гостя. Сетевые вызовы в тестах замоканы:
живой round-trip требует настроенного OAuth App и exchange-прокси (см. выше).
