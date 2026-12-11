import { BASE_PATH } from '../config';
import type { KVStore } from './storage';
import { browserSessionStore, prefixedStore } from './storage';
import type { AuthResult, OAuthAppConfig, OAuthError, Session } from './types';

export const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
export const GITHUB_USER_API_URL = 'https://api.github.com/user';
/** Профиль и создание задач в публичном harness-core; private repo access не запрашивается. */
export const OAUTH_SCOPE = 'read:user public_repo';

/**
 * Scope повторного входа оператора блока ключей: GitHub отвечает 403 на
 * Actions secrets/variables API без классического scope `repo`, поэтому
 * обычный вход его не запрашивает — только явное «войти с правами оператора».
 */
export const OPERATOR_OAUTH_SCOPE = `${OAUTH_SCOPE} repo`;

/** Ключ одноразового state в sessionStorage. */
export const PENDING_STATE_KEY = 'oauth:pending-state';

const HANDLED_CODES = new Set<string>();

export interface PendingAuth {
  state: string;
  createdAt: string;
}

export interface CallbackParams {
  code?: string;
  state?: string;
  error?: string;
  errorDescription?: string;
}

export interface ExchangeResponse {
  accessToken: string;
  scopes: string;
}

export interface GitHubProfile {
  userId: number;
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface StartLoginOptions {
  store?: KVStore;
  redirectUri?: string;
  /** Переопределение scope для повторного входа оператора. */
  scope?: string;
}

export interface HandleCallbackOptions {
  store?: KVStore;
  fetchImpl?: typeof fetch;
}

/** Адрес callback (его же надо регистрировать в OAuth App). */
export function callbackUrl(origin: string = window.location.origin): string {
  return origin + BASE_PATH;
}

/** Непредсказуемый одноразовый state: base64url от 16 случайных байт. */
export function randomState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export function base64UrlEncode(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes.at(i) ?? 0;
    const b1 = bytes.at(i + 1);
    const b2 = bytes.at(i + 2);
    out += alphabet[b0 >> 2];
    out += alphabet[((b0 & 0x03) << 4) | ((b1 ?? 0) >> 4)];
    if (b1 === undefined) break;
    out += alphabet[((b1 & 0x0f) << 2) | ((b2 ?? 0) >> 6)];
    if (b2 === undefined) break;
    out += alphabet[b2 & 0x3f];
  }
  return out;
}

export function buildAuthorizeUrl(
  config: OAuthAppConfig,
  state: string,
  redirectUri: string,
  scope: string = OAUTH_SCOPE,
): string {
  const url = new URL(GITHUB_AUTHORIZE_URL);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', scope);
  return url.toString();
}

export function savePendingState(store: KVStore, state: string): PendingAuth {
  const pending: PendingAuth = { state, createdAt: new Date().toISOString() };
  store.set(PENDING_STATE_KEY, JSON.stringify(pending));
  return pending;
}

/** Одноразовое чтение pending state: защита от повторного использования. */
export function consumePendingState(store: KVStore): PendingAuth | null {
  const raw = store.get(PENDING_STATE_KEY);
  if (raw === null) return null;
  store.remove(PENDING_STATE_KEY);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.state !== 'string' || record.state.length === 0) return null;
    if (typeof record.createdAt !== 'string') return null;
    return { state: record.state, createdAt: record.createdAt };
  } catch {
    return null;
  }
}

/** Готовит одноразовый state и возвращает URL авторизации GitHub. */
export function startLogin(
  config: OAuthAppConfig,
  options: StartLoginOptions = {},
): { authorizeUrl: string; redirectUri: string; state: string } {
  const store = options.store ?? prefixedStore(browserSessionStore());
  const redirectUri = options.redirectUri ?? callbackUrl();
  const state = randomState();
  savePendingState(store, state);
  return {
    authorizeUrl: buildAuthorizeUrl(config, state, redirectUri, options.scope),
    redirectUri,
    state,
  };
}

export function parseCallbackParams(search: string): CallbackParams {
  const params = new URLSearchParams(search);
  const result: CallbackParams = {};
  const code = params.get('code');
  if (code !== null && code !== '') result.code = code;
  const state = params.get('state');
  if (state !== null && state !== '') result.state = state;
  const error = params.get('error');
  if (error !== null && error !== '') result.error = error;
  const errorDescription = params.get('error_description');
  if (errorDescription !== null && errorDescription !== '') {
    result.errorDescription = errorDescription;
  }
  return result;
}

/** Есть ли в URL параметры OAuth callback (code+state или error). */
export function hasCallbackParams(search: string): boolean {
  const params = parseCallbackParams(search);
  return params.error !== undefined || (params.code !== undefined && params.state !== undefined);
}

/**
 * Обмен code на access token. Секрет client_secret есть только у серверного
 * exchange-прокси; клиент шлёт ему code и redirect_uri.
 */
export async function exchangeCodeForToken(
  code: string,
  config: OAuthAppConfig,
  redirectUri: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ExchangeResponse> {
  if (config.exchangeUrl.trim() === '') {
    throw new Error('exchange endpoint is not configured');
  }
  const response = await fetchImpl(config.exchangeUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ code, redirect_uri: redirectUri }),
  });
  if (!response.ok) {
    throw new Error(`exchange endpoint responded with status ${response.status}`);
  }
  const text = await response.text();
  let payload: ExchangeResponse;
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    payload = {
      accessToken: typeof json.access_token === 'string' ? json.access_token : '',
      scopes: typeof json.scope === 'string' ? json.scope : '',
    };
  } catch {
    // Прокси может пробросить form-encoded ответ GitHub как есть.
    const form = new URLSearchParams(text);
    payload = { accessToken: form.get('access_token') ?? '', scopes: form.get('scope') ?? '' };
  }
  if (payload.accessToken === '') {
    throw new Error('exchange response has no access_token');
  }
  return payload;
}

/** Профиль GitHub по access token; даёт неизменяемый user id. */
export async function fetchGitHubProfile(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GitHubProfile> {
  const response = await fetchImpl(GITHUB_USER_API_URL, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!response.ok) {
    throw new Error(`github /user responded with status ${response.status}`);
  }
  const json = (await response.json()) as Record<string, unknown>;
  const userId = typeof json.id === 'number' ? json.id : Number.NaN;
  const login = typeof json.login === 'string' ? json.login : '';
  if (!Number.isFinite(userId) || login === '') {
    throw new Error('github /user returned unexpected payload');
  }
  return {
    userId,
    login,
    name: typeof json.name === 'string' ? json.name : null,
    avatarUrl: typeof json.avatar_url === 'string' ? json.avatar_url : null,
  };
}

/**
 * Завершает OAuth-вход: проверяет одноразовый state, обменивает code на
 * токен через exchange-прокси и создаёт сессию по профилю GitHub.
 */
export async function handleCallback(
  params: CallbackParams,
  config: OAuthAppConfig | null,
  redirectUri: string,
  options: HandleCallbackOptions = {},
): Promise<AuthResult> {
  const store = options.store ?? prefixedStore(browserSessionStore());
  const fetchImpl = options.fetchImpl ?? fetch;
  const fail = (code: OAuthError['code'], message: string): AuthResult => ({
    ok: false,
    error: { code, message },
  });

  if (params.error !== undefined) {
    return fail('access_denied', params.errorDescription ?? `GitHub отклонил вход: ${params.error}`);
  }
  if (config === null || config.clientId.trim() === '' || config.exchangeUrl.trim() === '') {
    return fail(
      'config_missing',
      'OAuth-приложение не настроено: укажите client_id и exchange URL на странице входа.',
    );
  }
  if (params.code === undefined || params.state === undefined) {
    return fail('missing_code', 'В callback отсутствуют code и state.');
  }
  if (HANDLED_CODES.has(params.code)) {
    return fail('already_handled', 'Этот code уже был использован.');
  }
  const pending = consumePendingState(store);
  if (pending === null || pending.state !== params.state) {
    return fail('state_mismatch', 'OAuth state не совпал: вход устарел или параметры подделаны.');
  }
  HANDLED_CODES.add(params.code);
  try {
    const { accessToken, scopes } = await exchangeCodeForToken(
      params.code,
      config,
      redirectUri,
      fetchImpl,
    );
    try {
      const profile = await fetchGitHubProfile(accessToken, fetchImpl);
      const session: Session = {
        userId: profile.userId,
        login: profile.login,
        name: profile.name,
        avatarUrl: profile.avatarUrl,
        accessToken,
        scopes,
        createdAt: new Date().toISOString(),
      };
      return { ok: true, session };
    } catch (cause) {
      return fail('profile_failed', `Не удалось получить профиль GitHub: ${asMessage(cause)}`);
    }
  } catch (cause) {
    return fail('exchange_failed', `Обмен code на токен не удался: ${asMessage(cause)}`);
  }
}

function asMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
