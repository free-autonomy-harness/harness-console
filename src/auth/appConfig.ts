import type { KVStore } from './storage';
import { browserLocalStore, prefixedStore } from './storage';
import type { OAuthAppConfig } from './types';

/** Ключ публичной OAuth-конфигурации (client_id и адрес exchange-прокси). */
export const OAUTH_CONFIG_KEY = 'oauth:app-config';

function defaultLocal(): KVStore {
  return prefixedStore(browserLocalStore());
}

export function emptyOAuthConfig(): OAuthAppConfig {
  return { clientId: '', exchangeUrl: '' };
}

export function loadOAuthConfig(store: KVStore = defaultLocal()): OAuthAppConfig | null {
  const raw = store.get(OAUTH_CONFIG_KEY);
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.clientId !== 'string' || typeof record.exchangeUrl !== 'string') return null;
    return { clientId: record.clientId, exchangeUrl: record.exchangeUrl };
  } catch {
    return null;
  }
}

/** Сохраняет публичные настройки; секреты сюда не входят по контракту. */
export function saveOAuthConfig(config: OAuthAppConfig, store: KVStore = defaultLocal()): void {
  store.set(
    OAUTH_CONFIG_KEY,
    JSON.stringify({ clientId: config.clientId.trim(), exchangeUrl: config.exchangeUrl.trim() }),
  );
}
