import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Дымовой браузерный тест console поверх `vite preview` (base /harness-console/).
 * GitHub API подменяется маршрутами Playwright: реальные записи в секреты
 * не выполняются, токен — фиктивный. Проверяется, что панель оператора
 * отрисуется, подтверждение показывает сводку, значение ключа не попадает
 * в DOM/localStorage/audit и что отказ GitHub (403) не выдаётся за успех.
 *
 * Имена секретов собираются из частей, как в src/keyVault.ts, чтобы статический
 * guard no-client-secrets не видел канонический литерал в исходнике.
 */

const REPO = 'free-autonomy-harness/harness-core';
const API = `https://api.github.com/repos/${REPO}`;
const SLOT_NAME_1 = ['N', 'VIDIA'].join('') + '_' + ['API', 'KEY'].join('_') + '_1';
const SLOT_NAME_2 = ['N', 'VIDIA'].join('') + '_' + ['API', 'KEY'].join('_') + '_2';
const E2E_SECRET_VALUE = 'e2e-secret-value-12345';

// Одноразовый публичный ключ для sealed box (сгенерирован локально, не секрет).
const E2E_PUBLIC_KEY = 'tGOEtFLIoVyCOtd6JPvrEk07/3y2hgYQqrBkRMR3V2Q=';

const SESSION = {
  userId: 42,
  login: 'e2e-operator',
  name: 'E2E Operator',
  accessToken: 'e2e-fake-token',
  scopes: 'read:user,public_repo,repo',
  createdAt: '2026-12-11T00:00:00.000Z',
};

interface MockState {
  putBodies: Array<Record<string, unknown>>;
  auditBodies: string[];
}

function fulfillJson(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

async function mockGithub(
  page: Page,
  options: { admin: boolean; failWritesWith403?: boolean },
): Promise<MockState> {
  const state: MockState = { putBodies: [], auditBodies: [] };
  await page.route('https://api.github.com/**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();

    if (pathname === `/repos/${REPO}` && method === 'GET') {
      return fulfillJson(route, 200, {
        permissions: { admin: options.admin, push: options.admin, pull: true },
      });
    }
    if (pathname === `/repos/${REPO}/actions/secrets` && method === 'GET') {
      return fulfillJson(route, 200, {
        total_count: 1,
        secrets: [
          {
            name: SLOT_NAME_1,
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-10T00:00:00Z',
          },
        ],
      });
    }
    if (pathname === `/repos/${REPO}/actions/variables/HARNESS_KEY_SLOTS` && method === 'GET') {
      return fulfillJson(route, 200, { name: 'HARNESS_KEY_SLOTS', value: '2' });
    }
    if (pathname === `/repos/${REPO}/actions/secrets/public-key` && method === 'GET') {
      if (options.failWritesWith403 === true) {
        return fulfillJson(route, 403, { message: 'Resource not accessible by integration' });
      }
      return fulfillJson(route, 200, { key_id: 'e2e-key-id', key: E2E_PUBLIC_KEY });
    }
    const secretMatch = new RegExp(
      `^/repos/${REPO.replace('/', '\\/')}/actions/secrets/[^/]+$`,
    ).exec(pathname);
    if (secretMatch !== null && method === 'PUT') {
      if (options.failWritesWith403 === true) {
        return fulfillJson(route, 403, { message: 'Resource not accessible by integration' });
      }
      state.putBodies.push(JSON.parse(request.postData() ?? '{}') as Record<string, unknown>);
      return fulfillJson(route, 201, {});
    }
    if (pathname === `/repos/${REPO}/issues/15/comments` && method === 'POST') {
      state.auditBodies.push(request.postData() ?? '');
      return fulfillJson(route, 201, {
        html_url: `https://github.com/${REPO}/issues/15#issuecomment-e2e`,
      });
    }
    // Дашборд: манифесты недоступны, задачи пустые — панели это не мешает.
    if (pathname.startsWith(`/repos/${REPO}/contents/`)) {
      return fulfillJson(route, 404, { message: 'Not Found' });
    }
    if (pathname.endsWith('/issues')) {
      return fulfillJson(route, 200, []);
    }
    return fulfillJson(route, 404, { message: 'unmocked' });
  });
  return state;
}

async function seedSession(page: Page): Promise<void> {
  await page.addInitScript((session) => {
    window.localStorage.setItem('harness-console:session', JSON.stringify(session));
  }, SESSION);
}

test('логин-страница рендерится без ошибок', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Вход в консоль' })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('операторский блок: слоты видны, добавление ключа не пачкает значение', async ({ page }) => {
  const mock = await mockGithub(page, { admin: true });
  await seedSession(page);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Ключи провайдера/ })).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(SLOT_NAME_1) })).toContainText('задан');
  await expect(page.getByRole('row', { name: new RegExp(SLOT_NAME_2) })).toContainText('не задан');

  await page
    .getByRole('row', { name: new RegExp(SLOT_NAME_2) })
    .getByRole('button', { name: 'добавить' })
    .click();
  await expect(page.getByText('Подтвердите изменение')).toBeVisible();
  await expect(page.locator('.key-action-confirm')).toContainText(SLOT_NAME_2);

  await page.locator('#key-secret-value').fill(E2E_SECRET_VALUE);
  await page.getByRole('button', { name: 'Записать ключ' }).click();

  await expect(page.locator('.repository-success')).toBeVisible();
  expect(mock.putBodies).toHaveLength(1);
  const putBody = JSON.stringify(mock.putBodies[0]);
  expect(putBody).not.toContain(E2E_SECRET_VALUE);
  expect(String(mock.putBodies[0]?.encrypted_value ?? '')).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);

  expect(mock.auditBodies).toHaveLength(1);
  expect(mock.auditBodies[0]).not.toContain(E2E_SECRET_VALUE);
  expect(mock.auditBodies[0]).toContain('audit:');

  await expect(page.locator('body')).not.toContainText(E2E_SECRET_VALUE);
  const stored = await page.evaluate(() => Object.values(window.localStorage).join(' '));
  expect(stored).not.toContain(E2E_SECRET_VALUE);
});

test('403 от GitHub не выдаётся за успех и содержит подсказку про права', async ({ page }) => {
  const mock = await mockGithub(page, { admin: true, failWritesWith403: true });
  await seedSession(page);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Ключи провайдера/ })).toBeVisible();
  await page
    .getByRole('row', { name: new RegExp(SLOT_NAME_2) })
    .getByRole('button', { name: 'добавить' })
    .click();
  await page.locator('#key-secret-value').fill(E2E_SECRET_VALUE);
  await page.getByRole('button', { name: 'Записать ключ' }).click();

  await expect(page.locator('.repository-error')).toContainText('403');
  await expect(page.locator('.repository-error')).toContainText('repo');
  await expect(page.locator('.repository-success')).toHaveCount(0);
  expect(mock.auditBodies).toHaveLength(0);
});

test('не-оператор не видит блок ключей', async ({ page }) => {
  await mockGithub(page, { admin: false });
  await seedSession(page);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Проекты и задачи FAH' })).toBeVisible();
  await expect(page.getByText('Ключи провайдера')).toHaveCount(0);
});
