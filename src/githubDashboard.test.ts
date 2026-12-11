import { describe, expect, it, vi } from 'vitest';
import { loadDashboard } from './githubDashboard';
import { PROJECT_ALIASES } from './dashboard';

function manifest(alias: string): string {
  const suffix = alias === 'core' ? '' : `-${alias}`;
  const live = alias === 'fain' || alias === 'console'
    ? `deployment:\n  url: https://free-autonomy-harness.github.io/harness${suffix}/\n`
    : '';
  return `alias: ${alias}\nrepo: free-autonomy-harness/harness${suffix}\n${live}`;
}

function issue(number: number, alias: string, comments = 0): Record<string, unknown> {
  return {
    number,
    title: `[${alias}] Live task ${number}`,
    state: 'open',
    labels: [{ name: `target:${alias}` }, { name: 'harness:active' }],
    html_url: `https://github.com/free-autonomy-harness/harness-core/issues/${number}`,
    updated_at: '2026-12-11T12:00:00Z',
    closed_at: null,
    comments,
  };
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function text(payload: string, status = 200): Response {
  return new Response(payload, { status });
}

function aliasFromIssues(url: URL): string {
  return url.searchParams.get('labels')?.replace('target:', '') ?? '';
}

function manifestAlias(url: URL): string | null {
  return /\/contents\/targets\/([a-z]+)\.yml$/.exec(url.pathname)?.[1] ?? null;
}

describe('GitHub dashboard loading', () => {
  it('загружает четыре manifest/issues набора и обогащает задачу PR/итогом только GET', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = new URL(String(input));
      const manifestName = manifestAlias(url);
      if (manifestName !== null) return text(manifest(manifestName));
      if (url.pathname.endsWith('/issues')) {
        return json(aliasFromIssues(url) === 'fain' ? [issue(60, 'fain', 1)] : []);
      }
      if (url.pathname.endsWith('/issues/60/comments')) {
        return json([
          {
            body: '## Harness: что происходит\n\n- ✅ **[Pull request](https://github.com/free-autonomy-harness/harness-fain/pull/44)**: done',
          },
          {
            body: '## Harness: состояние итерации\n\n- Завершено: **да ✅**\n\nСделано: Починили live feed\n\n<!-- harness-state v1 -->\n```json\n{"iteration": 3, "finished": true, "summary": "Починили live feed"}\n```',
          },
        ]);
      }
      throw new Error(`unexpected URL ${url.toString()}`);
    });

    const result = await loadDashboard('oauth-user-token', { fetchImpl });
    expect(result.map((project) => project.alias)).toEqual(PROJECT_ALIASES);
    expect(result.every((project) => project.manifestError === null)).toBe(true);
    expect(result.every((project) => project.issuesError === null)).toBe(true);
    expect(result[0]?.tasks[0]).toMatchObject({
      number: 60,
      state: 'active',
      prNumber: 44,
      prUrl: 'https://github.com/free-autonomy-harness/harness-fain/pull/44',
      summary: 'Починили live feed',
      detailsError: null,
    });
    expect(result[1]?.project?.liveUrl).toBe(
      'https://free-autonomy-harness.github.io/harness-console/',
    );
    expect(result[2]?.project?.liveUrl).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(9);
    for (const [input, init] of fetchImpl.mock.calls) {
      expect(String(input)).not.toContain('oauth-user-token');
      expect(init?.method).toBe('GET');
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer oauth-user-token');
      expect(urlLabels(input)).not.toBe('target:wrong');
    }
  });

  it('изолирует 401/403/404/network по карточкам и сохраняет остальные проекты', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const manifestName = manifestAlias(url);
      if (manifestName === 'console') return text('denied', 401);
      if (manifestName === 'integrations') return text('missing', 404);
      if (manifestName !== null) return text(manifest(manifestName));
      if (url.pathname.endsWith('/issues')) {
        const alias = aliasFromIssues(url);
        if (alias === 'fain') return json({ message: 'rate limited' }, 403);
        if (alias === 'core') throw new TypeError('network down');
        return json([]);
      }
      throw new Error(`unexpected URL ${url.toString()}`);
    });

    const result = await loadDashboard('token', { fetchImpl });
    expect(result[0]?.project?.alias).toBe('fain');
    expect(result[0]?.issuesError).toContain('403');
    expect(result[1]?.manifestError).toContain('401');
    expect(result[1]?.issuesError).toBeNull();
    expect(result[2]?.manifestError).toContain('404');
    expect(result[2]?.issuesError).toBeNull();
    expect(result[3]?.project?.alias).toBe('core');
    expect(result[3]?.issuesError).toContain('недоступен');
    expect(result[1]?.project).toBeNull();
    expect(result[2]?.project).toBeNull();
  });

  it('превращает malformed YAML/JSON в error state, а не в rejected page load', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const manifestName = manifestAlias(url);
      if (manifestName === 'fain') return text('alias: [broken\nrepo: owner/repo');
      if (manifestName !== null) return text(manifest(manifestName));
      if (url.pathname.endsWith('/issues')) {
        return aliasFromIssues(url) === 'fain' ? json({ unexpected: true }) : json([]);
      }
      throw new Error(`unexpected URL ${url.toString()}`);
    });

    await expect(loadDashboard('token', { fetchImpl })).resolves.toHaveLength(4);
    const result = await loadDashboard('token', { fetchImpl });
    expect(result[0]?.manifestError).toContain('неожиданные данные');
    expect(result[0]?.issuesError).toContain('неожиданные данные');
    expect(result[1]?.manifestError).toBeNull();
    expect(result[1]?.issuesError).toBeNull();
  });

  it('сохраняет issue при частичном отказе comments и показывает details error', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const manifestName = manifestAlias(url);
      if (manifestName !== null) return text(manifest(manifestName));
      if (url.pathname.endsWith('/issues')) {
        return json(aliasFromIssues(url) === 'console' ? [issue(63, 'console', 2)] : []);
      }
      if (url.pathname.endsWith('/issues/63/comments')) return json({ message: 'forbidden' }, 403);
      throw new Error(`unexpected URL ${url.toString()}`);
    });

    const result = await loadDashboard('token', { fetchImpl });
    expect(result[1]?.issuesError).toBeNull();
    expect(result[1]?.tasks).toHaveLength(1);
    expect(result[1]?.tasks[0]?.number).toBe(63);
    expect(result[1]?.tasks[0]?.detailsError).toContain('403');
  });

  it('не делает comments request при comments=0', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const manifestName = manifestAlias(url);
      if (manifestName !== null) return text(manifest(manifestName));
      if (url.pathname.endsWith('/issues')) {
        return json(aliasFromIssues(url) === 'core' ? [issue(15, 'core')] : []);
      }
      throw new Error('comments must not be requested');
    });

    const result = await loadDashboard('token', { fetchImpl });
    expect(result[3]?.tasks[0]?.number).toBe(15);
    expect(fetchImpl).toHaveBeenCalledTimes(8);
  });
});

function urlLabels(input: RequestInfo | URL): string | null {
  return new URL(String(input)).searchParams.get('labels');
}
