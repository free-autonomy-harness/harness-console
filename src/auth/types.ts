/** Сессия пользователя консоли. Привязана к неизменяемому GitHub user id. */
export interface Session {
  /** Неизменяемый числовой идентификатор GitHub-пользователя (ключ данных). */
  userId: number;
  /** Текущий логин — может измениться, ключом данных не является. */
  login: string;
  name: string | null;
  avatarUrl: string | null;
  /** OAuth access token; хранится только в этом браузере. */
  accessToken: string;
  /** Scope, выданные GitHub (например, "read:user"). */
  scopes: string;
  /** ISO-время создания сессии. */
  createdAt: string;
}

/** Публичная конфигурация OAuth-приложения; секретов здесь нет и быть не должно. */
export interface OAuthAppConfig {
  /** Client ID GitHub OAuth App — публичное значение. */
  clientId: string;
  /** URL серверного exchange-прокси, который единственный держит client_secret. */
  exchangeUrl: string;
}

export interface OAuthError {
  code:
    | 'config_missing'
    | 'access_denied'
    | 'state_mismatch'
    | 'missing_code'
    | 'exchange_failed'
    | 'profile_failed'
    | 'already_handled';
  message: string;
}

export type AuthResult =
  | { ok: true; session: Session }
  | { ok: false; error: OAuthError };
