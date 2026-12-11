/**
 * Smoke-рендер консоли: раздел «Прогоны» не должен ронять основной цикл
 * страницы. Полный браузерный smoke под vite preview выполняет внешний
 * verifier харнеса (@playwright/test); здесь проверяем, что дерево с
 * RunsSection рендерится без исключений и не показывает токен сессии.
 */
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { ConsolePage } from './ConsolePage';
import type { Session } from '../auth/types';

const session: Session = {
  userId: 1,
  login: 'octo-operator',
  name: 'Octo',
  avatarUrl: null,
  accessToken: 'session-access-token',
  scopes: 'read:user public_repo',
  createdAt: '2026-12-11T00:00:00.000Z',
};

describe('ConsolePage render smoke', () => {
  it('рендерит страницу с разделом «Прогоны» без исключений', () => {
    const html = renderToString(
      <ConsolePage session={session} onSignOut={() => undefined} />,
    );
    expect(html).toContain('runs-card');
    expect(html).toContain('Прогоны');
    expect(html).toContain('Загружаем каталог workflow и историю прогонов');
    expect(html).toContain('Проекты и задачи FAH');
    expect(html).toContain('Создать репозиторий');
    expect(html).not.toContain('session-access-token');
  });
});
