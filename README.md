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

## Live-дашборд FAH

После OAuth основным содержимым консоли является дашборд проектов и задач, а не
локальная демо-хроника. Клиент выполняет только GET-запросы к GitHub REST с
access token текущей сессии в `Authorization` header:

- `GET /repos/free-autonomy-harness/harness-core/contents/targets/<alias>.yml`
  для `fain`, `console`, `integrations`, `core`; из манифеста читаются `alias`,
  `repo`, опциональные `name`, `deployment.url` и `chronicle_url`;
- `GET /repos/free-autonomy-harness/harness-core/issues?state=all&labels=target:<alias>`
  с пагинацией; pull request'ы из смешанного issues API отфильтровываются;
- `GET /repos/free-autonomy-harness/harness-core/issues/<number>/comments` для
  связанных PR (progress-комментарий) и итога задачи: state-комментарий
  harness (`<!-- harness-state v1 -->` с JSON `summary`, fallback на строку
  «Сделано: …»).

Состояния выводятся из `harness:task`, `harness:active`/`harness:continue`,
`harness:done`, `harness:failed`/`harness:blocked` и
`harness:needs-approval`. Верхняя карточка объединяет последние `done` между
проектами. Отдельная ссылка ведёт на
https://free-autonomy-harness.github.io/harness-chronicle/.

Ошибка манифеста, issues или comments изолируется в соответствующей карточке:
остальные проекты и локальная хроника продолжают работать. Ответы 401/403/404,
сетевые сбои, пустые и malformed payload имеют явный error/empty state; сессия
при ошибке API не удаляется автоматически. Live-ссылка показывается только если
она действительно задана в target-манифесте.

## Создание репозитория через задачу харнесу

Кнопка «Создать репозиторий» на дашборде открывает форму: имя
(`harness-<slug>`, только `a-z`, `0-9`, дефис и подчёркивание, не длиннее 100
символов), target/template (`vite` или `leaf`) и короткое описание.

По submit консоль создаёт **только issue** в `free-autonomy-harness/harness-core`
OAuth-токеном текущей сессии (`POST /repos/free-autonomy-harness/harness-core/issues`)
с детерминированным текстом `создай репо \`harness-<slug>\``, `template: …` и
описанием. Прямого создания репозитория из браузера нет и не было; запуск
выполняет существующий контур issue → triage → manage/repo-new. Issue создаётся
без labels: GitHub может молча отбросить labels у пользователя без push-доступа,
поэтому запуск возможен по тексту тела, а лейбл (если нужен) вешает on-open
automation.

После ответа консоль показывает ссылку на созданную issue, статус «отправлено
харнесу» и отдельно вычисленную по имени ссылку на будущий репозиторий
(`https://github.com/free-autonomy-harness/harness-<slug>`). Статус подтверждает
только отправку: репозиторий ещё не создан. Ошибки GitHub (нет прав, дубликат
имени, `HARNESS_AUTOCREATE_REPOS` выключен, clarify) показываются текстом из
ответа, а не маскируются под успех; не-JSON и malformed 2xx-ответы тоже не
считаются созданием issue.

Полный цикл (живое создание репозитория харнесом и browser verify) — отдельная
задача; здесь проверяется только постановка задачи харнесу.

## Прогоны и audit-дневник

Раздел «Прогоны» консоли работает с существующими GitHub Actions workflow —
бизнес-логика dispatch/publish в JS не дублируется:

- **История** последних 15 прогонов `core / dispatch`, `core / publish` и
  `work / agent`: статус/conclusion, время, ссылка на run и target/issue,
  распознанные из `display_title` (`console #66`, `[console] …`, `#66`).
  Репозитории workflow берутся из target-манифестов алиасов `core` и `work`
  (плюс `harness-core` как кандидат), а сами workflow ищутся точным совпадением
  имени через `GET /actions/workflows` — пути и id файлов не хардкодятся.
- **Ручной запуск** `core / dispatch`, `core / publish` и `work / test-user`
  через `workflow_dispatch` на default branch. Поля формы читаются из
  live-файла workflow (`workflow_dispatch.inputs`); если файл недоступен или не
  парсится, используется базовая схема (`target`, `issue`, для publish ещё
  `run_id`) с явной note. Ответ GitHub на неподходящие inputs (422) показывается
  текстом, а не маскируется под успех.
- **Отмена** активного прогона (`queued`/`in_progress`) через
  `POST /actions/runs/{id}/cancel`; 409 «уже завершён» и ошибки прав видны явно.
- **Retry** выполняется комментарием `/harness retry` к задаче из
  `display_title` — запускается существующий контур харнеса, ничего нового
  консоль не выдумывает.
- **Только оператор**: права определяются по `GET /repos/free-autonomy-harness/harness-core`
  (`permissions.push`/`admin`) для OAuth-токена текущей сессии. Не-оператор видит
  историю, но кнопки действий скрыты с объяснением; GitHub остаётся источником
  истины — 401/403/404/409/422 показываются как есть.
- **Audit-дневник**: каждое действие (dispatch/cancel/retry) дописывает
  комментарий в issue #15 с маркером `<!-- console-audit v1 -->`: actor, action,
  workflow, run/issue, target, время, ссылка. Значения вычищаются от строк,
  похожих на токены; токен сессии в audit не попадает. Консоль только
  добавляет свои комментарии и не трогает harness-state и чужие данные.

Ошибки раздела изолированы: недоступный каталог workflow, история или audit не
ломают дашборд и локальную хронику.

## Вход через GitHub OAuth

Вход без паролей: authorization code flow GitHub, без локальных аккаунтов.
Сессия привязана к неизменяемому GitHub user id; личная хроника и права
владельца ключуются по нему (логин может смениться — данные не теряются).

Поток:

1. Страница входа сохраняет одноразовый `state` (sessionStorage) и
   перенаправляет на `https://github.com/login/oauth/authorize` с
   `client_id`, `redirect_uri` и `scope=read:user public_repo` (`public_repo` нужен
   для создания issue в публичном harness-core).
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
   ответ — JSON `{"access_token": "...", "scope": "read:user public_repo"}` либо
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

- Запрашиваются минимальные scope `read:user public_repo`: профиль плюс
  создание issue в публичном harness-core; доступ к приватным репозиториям не
  запрашивается.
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
хроники между user id и права гостя, а также создание create_repo-задачи:
валидацию имени/template/описания, детерминированный текст issue без labels,
ошибки GitHub (403/422/duplicate/HARNESS_AUTOCREATE_REPOS/clarify) без ложного
success, malformed 2xx и сетевые сбои. Сетевые вызовы в тестах замоканы:
живой round-trip требует настроенного OAuth App и exchange-прокси (см. выше).
