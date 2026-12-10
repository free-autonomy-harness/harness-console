import { useState } from 'react';
import { BASE_PATH } from '../config';
import { emptyOAuthConfig, loadOAuthConfig, saveOAuthConfig } from '../auth/appConfig';
import { callbackUrl, OAUTH_SCOPE } from '../auth/oauth';
import type { OAuthAppConfig } from '../auth/types';

interface LoginPageProps {
  /** Запускает редирект на GitHub authorize с сохранённым одноразовым state. */
  onLogin: (config: OAuthAppConfig) => void;
}

export function LoginPage({ onLogin }: LoginPageProps) {
  const [stored] = useState(() => loadOAuthConfig());
  const [config, setConfig] = useState<OAuthAppConfig>(() => stored ?? emptyOAuthConfig());
  const [saved] = useState(() => stored !== null);
  const [editing, setEditing] = useState(
    () => stored === null || stored.clientId.trim() === '' || stored.exchangeUrl.trim() === '',
  );

  const ready = config.clientId.trim() !== '' && config.exchangeUrl.trim() !== '';

  const handleSave = (): void => {
    if (!ready) return;
    const next: OAuthAppConfig = {
      clientId: config.clientId.trim(),
      exchangeUrl: config.exchangeUrl.trim(),
    };
    saveOAuthConfig(next);
    setConfig(next);
    setEditing(false);
  };

  return (
    <main className="login">
      <h1>Вход в консоль</h1>
      <p className="login-lead">
        Только GitHub OAuth, без паролей: консоль перенаправит на github.com, а
        сессия привяжется к вашему GitHub user id.
      </p>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => onLogin(config)}
        disabled={!ready}
      >
        Войти через GitHub
      </button>
      {!ready && (
        <p className="login-hint">Кнопка станет активной после настройки OAuth-приложения.</p>
      )}

      {editing ? (
        <section className="oauth-config">
          <h2>Настройка OAuth-приложения</h2>
          <p>
            Секреты в клиент не встраиваются: client_id публичный, а обмен code
            на токен выполняет серверный exchange-прокси с client_secret.
          </p>
          <label>
            GitHub client_id
            <input
              value={config.clientId}
              onChange={(event) => setConfig({ ...config, clientId: event.target.value })}
              placeholder="Ov23li..."
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <label>
            URL exchange-прокси
            <input
              value={config.exchangeUrl}
              onChange={(event) => setConfig({ ...config, exchangeUrl: event.target.value })}
              placeholder="https://.../github/oauth/exchange"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <p>
            Зарегистрируйте в OAuth App callback URL:{' '}
            <code>{callbackUrl()}</code>
          </p>
          <button type="button" className="btn" onClick={handleSave} disabled={!ready}>
            Сохранить
          </button>
          {saved && (
            <p className="login-hint">
              Прошлые настройки были сохранены в этом браузере и будут перезаписаны.
            </p>
          )}
        </section>
      ) : (
        <p className="login-hint">
          <button type="button" className="btn-link" onClick={() => setEditing(true)}>
            Изменить OAuth-настройки
          </button>
          {' · '}scope: <code>{OAUTH_SCOPE}</code>
          {' · '}base path: <code>{BASE_PATH}</code>
        </p>
      )}
    </main>
  );
}
