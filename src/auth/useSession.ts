import { useCallback, useState } from 'react';
import { clearSession, loadSession, saveSession } from './session';
import type { Session } from './types';

/** Сессия живёт в состоянии App и синхронно сохраняется в localStorage. */
export function useSession(): {
  session: Session | null;
  signIn: (session: Session) => void;
  signOut: () => void;
} {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const signIn = useCallback((next: Session) => {
    saveSession(next);
    setSession(next);
  }, []);
  const signOut = useCallback(() => {
    clearSession();
    setSession(null);
  }, []);
  return { session, signIn, signOut };
}
