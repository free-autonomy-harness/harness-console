import { useCallback, useMemo, useState } from 'react';
import type { Session } from '../auth/types';
import { ChronicleStore } from './chronicle';
import type { ChronicleEntry } from './chronicle';

/** Хроника текущей сессии; данные хранятся по GitHub user id владельца. */
export function useChronicle(session: Session | null): {
  entries: ChronicleEntry[];
  add: (text: string) => boolean;
  remove: (entryId: string) => void;
} {
  const store = useMemo(() => new ChronicleStore(), []);
  const [entries, setEntries] = useState<ChronicleEntry[]>(() =>
    session === null ? [] : store.list(session.userId),
  );

  const add = useCallback(
    (text: string): boolean => {
      if (session === null) return false;
      const entry = store.add(session.userId, text);
      if (entry === null) return false;
      setEntries(store.list(session.userId));
      return true;
    },
    [session, store],
  );

  const remove = useCallback(
    (entryId: string): void => {
      if (session === null) return;
      store.remove(session.userId, entryId);
      setEntries(store.list(session.userId));
    },
    [session, store],
  );

  return { entries, add, remove };
}
