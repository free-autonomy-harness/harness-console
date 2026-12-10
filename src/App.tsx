import { useEffect, useRef, useState } from 'react';
import { CallbackPage } from './components/CallbackPage';
import { ConsolePage } from './components/ConsolePage';
import { LoginPage } from './components/LoginPage';
import { loadOAuthConfig } from './auth/appConfig';
import {
  callbackUrl,
  handleCallback,
  hasCallbackParams,
  parseCallbackParams,
  startLogin,
} from './auth/oauth';
import type { CallbackParams } from './auth/oauth';
import { useSession } from './auth/useSession';
import type { OAuthAppConfig, OAuthError } from './auth/types';

type View =
  | { kind: 'loading' }
  | { kind: 'login' }
  | { kind: 'callback-progress' }
  | { kind: 'callback-error'; error: OAuthError }
  | { kind: 'console' };

export function App() {
  const { session, signIn, signOut } = useSession();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const callbackStarted = useRef(false);

  const runCallback = async (params: CallbackParams): Promise<void> => {
    const result = await handleCallback(params, loadOAuthConfig(), callbackUrl());
    if (result.ok) {
      signIn(result.session);
      setView({ kind: 'console' });
    } else {
      setView({ kind: 'callback-error', error: result.error });
    }
  };

  useEffect(() => {
    // StrictMode в dev монтирует effect дважды: повторный обмен одноразового
    // code недопустим, поэтому callback обрабатываем ровно один раз.
    if (callbackStarted.current) return;
    callbackStarted.current = true;

    const search = window.location.search;
    if (hasCallbackParams(search)) {
      // Убираем code/state из адреса до обмена: refresh не должен
      // переиспользовать код, а токен не должен остаться в URL.
      window.history.replaceState(null, '', window.location.pathname);
      setView({ kind: 'callback-progress' });
      void runCallback(parseCallbackParams(search));
      return;
    }
    setView(session !== null ? { kind: 'console' } : { kind: 'login' });
    // effect читает сессию один раз при монтировании — без зависимостей.
  }, []);

  const startSignIn = (config: OAuthAppConfig): void => {
    const { authorizeUrl } = startLogin(config);
    window.location.assign(authorizeUrl);
  };

  const handleSignOut = (): void => {
    signOut();
    setView({ kind: 'login' });
  };

  if (view.kind === 'loading') {
    return (
      <main className="loading">
        <h1>Загрузка…</h1>
      </main>
    );
  }
  if (view.kind === 'login') {
    return <LoginPage onLogin={startSignIn} />;
  }
  if (view.kind === 'callback-progress') {
    return <CallbackPage status="progress" />;
  }
  if (view.kind === 'callback-error') {
    return <CallbackPage status="error" error={view.error} />;
  }
  if (session === null) {
    return <LoginPage onLogin={startSignIn} />;
  }
  return <ConsolePage key={session.userId} session={session} onSignOut={handleSignOut} />;
}
