import type { OAuthError } from '../auth/types';

interface CallbackPageProps {
  status: 'progress' | 'error';
  error?: OAuthError;
}

export function CallbackPage({ status, error }: CallbackPageProps) {
  if (status === 'progress') {
    return (
      <main className="callback">
        <h1>Завершаем вход…</h1>
        <p>Проверяем state и обмениваем code на сессию через exchange-прокси.</p>
      </main>
    );
  }
  return (
    <main className="callback">
      <h1>Вход не выполнен</h1>
      <p className="error-text">{error?.message ?? 'Неизвестная ошибка OAuth.'}</p>
      <p>
        Код ошибки: <code>{error?.code ?? 'unknown'}</code>
      </p>
      <a className="btn btn-primary" href="./">
        Вернуться к входу
      </a>
    </main>
  );
}
