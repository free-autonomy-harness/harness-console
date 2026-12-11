import { describe, expect, it } from 'vitest';
import {
  base64UrlEncode,
  buildAuthorizeUrl,
  consumePendingState,
  handleCallback,
  hasCallbackParams,
  parseCallbackParams,
  PENDING_STATE_KEY,
  randomState,
  savePendingState,
  startLogin,
} from './oauth';
import { memoryStore } from './storage';
import type { OAuthAppConfig } from './types';

const config: OAuthAppConfig = {
  clientId: 'client-123',
  exchangeUrl: 'https://proxy.example/github/exchange',
};
const redirectUri = 'https://free-autonomy-harness.github.io/harness-console/';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function urlOf(input: string | URL | Request): string {
  return typeof input === 'string' ? input : String(input);
}

describe('randomState', () => {
  it('возвращает непредсказуемые значения без padding', () => {
    const first = randomState();
    const second = randomState();
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});

describe('base64UrlEncode', () => {
  it('кодирует известные векторы', () => {
    expect(base64UrlEncode(new TextEncoder().encode('hello'))).toBe('aGVsbG8');
    expect(base64UrlEncode(new Uint8Array([0, 0, 0]))).toBe('AAAA');
  });
});

describe('buildAuthorizeUrl', () => {
  it('содержит client_id, redirect_uri, state и scope, но не секреты', () => {
    const url = new URL(buildAuthorizeUrl(config, 'state-xyz', redirectUri));
    expect(`${url.origin}${url.pathname}`).toBe('https://github.com/login/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('client-123');
    expect(url.searchParams.get('redirect_uri')).toBe(redirectUri);
    expect(url.searchParams.get('state')).toBe('state-xyz');
    expect(url.searchParams.get('scope')).toBe('read:user public_repo');
    expect(buildAuthorizeUrl(config, 's', redirectUri).toLowerCase()).not.toContain('secret');
  });
});

describe('pending state', () => {
  it('state одноразовый: повторное потребление возвращает null', () => {
    const store = memoryStore();
    savePendingState(store, 's1');
    expect(consumePendingState(store)).toEqual({
      state: 's1',
      createdAt: expect.any(String),
    });
    expect(consumePendingState(store)).toBeNull();
  });

  it('битый JSON не ломает consume', () => {
    const store = memoryStore();
    store.set(PENDING_STATE_KEY, '{broken');
    expect(consumePendingState(store)).toBeNull();
  });
});

describe('startLogin', () => {
  it('сохраняет state и ведёт на authorize с redirect_uri на base path', () => {
    const store = memoryStore();
    const { authorizeUrl, redirectUri: back, state } = startLogin(config, {
      store,
      redirectUri,
    });
    expect(back).toBe(redirectUri);
    expect(consumePendingState(store)?.state).toBe(state);
    const url = new URL(authorizeUrl);
    expect(url.searchParams.get('client_id')).toBe('client-123');
    expect(url.searchParams.get('state')).toBe(state);
    expect(url.searchParams.get('redirect_uri')).toBe(redirectUri);
    expect(url.searchParams.get('scope')).toBe('read:user public_repo');
  });
});

describe('parseCallbackParams', () => {
  it('читает code и state', () => {
    expect(parseCallbackParams('?code=c1&state=s1')).toEqual({ code: 'c1', state: 's1' });
  });

  it('читает error и описание', () => {
    const params = parseCallbackParams(
      '?error=access_denied&error_description=%D0%BE%D1%82%D0%BA%D0%B0%D0%B7',
    );
    expect(params.error).toBe('access_denied');
    expect(params.errorDescription).toBe('отказ');
  });

  it('пустой поиск даёт пустой результат', () => {
    expect(parseCallbackParams('')).toEqual({});
  });

  it('hasCallbackParams требует code+state или error', () => {
    expect(hasCallbackParams('?code=c&state=s')).toBe(true);
    expect(hasCallbackParams('?error=access_denied')).toBe(true);
    expect(hasCallbackParams('?code=c')).toBe(false);
    expect(hasCallbackParams('')).toBe(false);
  });
});

describe('handleCallback', () => {
  it('успешный вход: state валиден, обмен и профиль ок → сессия с user id', async () => {
    const store = memoryStore();
    savePendingState(store, 'st-ok');
    const calls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = urlOf(input);
      calls.push(url);
      if (url === config.exchangeUrl) {
        expect(init?.method).toBe('POST');
        return jsonResponse({ access_token: 'tok-ok', scope: 'read:user' });
      }
      return jsonResponse({
        id: 42,
        login: 'octo',
        name: 'Octo Cat',
        avatar_url: 'https://example/a.png',
      });
    }) as typeof fetch;

    const result = await handleCallback(
      { code: 'code-ok', state: 'st-ok' },
      config,
      redirectUri,
      { store, fetchImpl },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.session.userId).toBe(42);
      expect(result.session.login).toBe('octo');
      expect(result.session.name).toBe('Octo Cat');
      expect(result.session.accessToken).toBe('tok-ok');
      expect(result.session.scopes).toBe('read:user');
    }
    expect(calls).toEqual([config.exchangeUrl, 'https://api.github.com/user']);
  });

  it('exchange-прокси получает code и redirect_uri, но не секрет', async () => {
    const store = memoryStore();
    savePendingState(store, 'st-body');
    let body = '';
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      if (urlOf(input) === config.exchangeUrl) {
        body = String(init?.body ?? '');
        return jsonResponse({ access_token: 't', scope: '' });
      }
      return jsonResponse({ id: 1, login: 'a' });
    }) as typeof fetch;

    await handleCallback({ code: 'code-body', state: 'st-body' }, config, redirectUri, {
      store,
      fetchImpl,
    });

    const parsed = JSON.parse(body) as Record<string, unknown>;
    expect(parsed['code']).toBe('code-body');
    expect(parsed['redirect_uri']).toBe(redirectUri);
    expect(body.toLowerCase()).not.toContain('secret');
  });

  it('поддельный state отклонён, обмен не выполняется, state потрачен', async () => {
    const store = memoryStore();
    savePendingState(store, 'real-state');
    let networkCalls = 0;
    const fetchImpl = (async () => {
      networkCalls += 1;
      return jsonResponse({});
    }) as typeof fetch;

    const result = await handleCallback(
      { code: 'code-x', state: 'forged-state' },
      config,
      redirectUri,
      { store, fetchImpl },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('state_mismatch');
    expect(networkCalls).toBe(0);
    expect(consumePendingState(store)).toBeNull();
  });

  it('access_denied от GitHub не создаёт сессию и не ходит в сеть', async () => {
    const fetchImpl = (async () => {
      throw new Error('network must not be used');
    }) as typeof fetch;

    const result = await handleCallback(
      { error: 'access_denied', errorDescription: 'юзер отменил' },
      config,
      redirectUri,
      { store: memoryStore(), fetchImpl },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('access_denied');
      expect(result.error.message).toContain('отменил');
    }
  });

  it('без настроенного OAuth-приложения вход не выполняется', async () => {
    const fetchImpl = (async () => {
      throw new Error('network must not be used');
    }) as typeof fetch;

    for (const broken of [null, { clientId: '', exchangeUrl: '' }]) {
      const result = await handleCallback(
        { code: 'c', state: 's' },
        broken as OAuthAppConfig | null,
        redirectUri,
        { store: memoryStore(), fetchImpl },
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('config_missing');
    }
  });

  it('ошибка exchange-прокси не создаёт сессию', async () => {
    const store = memoryStore();
    savePendingState(store, 'st-500');
    const fetchImpl = (async () => jsonResponse({ error: 'bad_code' }, 500)) as typeof fetch;

    const result = await handleCallback({ code: 'code-500', state: 'st-500' }, config, redirectUri, {
      store,
      fetchImpl,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('exchange_failed');
      expect(result.error.message).toContain('500');
    }
  });

  it('form-encoded ответ прокси разбирается', async () => {
    const store = memoryStore();
    savePendingState(store, 'st-form');
    const fetchImpl = (async (input: string | URL | Request) => {
      if (urlOf(input) === config.exchangeUrl) {
        return new Response('access_token=tok-form&scope=read:user', {
          status: 200,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        });
      }
      return jsonResponse({ id: 7, login: 'form-user' });
    }) as typeof fetch;

    const result = await handleCallback({ code: 'code-form', state: 'st-form' }, config, redirectUri, {
      store,
      fetchImpl,
    });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.session.accessToken).toBe('tok-form');
  });

  it('повторно использовать тот же code нельзя', async () => {
    const store = memoryStore();
    const fetchImpl = (async (input: string | URL | Request) => {
      if (urlOf(input) === config.exchangeUrl) {
        return jsonResponse({ access_token: 'tok-r', scope: '' });
      }
      return jsonResponse({ id: 9, login: 'replay' });
    }) as typeof fetch;

    savePendingState(store, 'st-replay');
    const first = await handleCallback(
      { code: 'code-replay', state: 'st-replay' },
      config,
      redirectUri,
      { store, fetchImpl },
    );
    expect(first.ok).toBe(true);

    savePendingState(store, 'st-replay');
    const second = await handleCallback(
      { code: 'code-replay', state: 'st-replay' },
      config,
      redirectUri,
      { store, fetchImpl },
    );
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe('already_handled');
  });

  it('провал получения профиля не создаёт сессию', async () => {
    const store = memoryStore();
    savePendingState(store, 'st-profile');
    const fetchImpl = (async (input: string | URL | Request) => {
      if (urlOf(input) === config.exchangeUrl) {
        return jsonResponse({ access_token: 'tok-p', scope: '' });
      }
      return jsonResponse({ message: 'Bad credentials' }, 401);
    }) as typeof fetch;

    const result = await handleCallback(
      { code: 'code-profile', state: 'st-profile' },
      config,
      redirectUri,
      { store, fetchImpl },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('profile_failed');
  });
});
