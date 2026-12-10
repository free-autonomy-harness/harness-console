import { useState } from 'react';
import { APP_NAME, BASE_PATH, LIVE_URL } from '../config';
import type { Session } from '../auth/types';
import { useChronicle } from '../chronicle/useChronicle';
import { permissionsFor } from '../permissions';

interface ConsolePageProps {
  session: Session;
  onSignOut: () => void;
}

export function ConsolePage({ session, onSignOut }: ConsolePageProps) {
  const { entries, add, remove } = useChronicle(session);
  const permissions = permissionsFor(session);
  const [draft, setDraft] = useState('');

  const handleAdd = (): void => {
    if (add(draft)) setDraft('');
  };

  return (
    <main className="console">
      <header className="console-header">
        <h1>{APP_NAME}</h1>
        <div className="user-box">
          {session.avatarUrl !== null && (
            <img
              className="avatar"
              src={session.avatarUrl}
              alt=""
              width={40}
              height={40}
              referrerPolicy="no-referrer"
            />
          )}
          <div>
            <div className="user-login">@{session.login}</div>
            <div className="user-name">{session.name ?? String(session.userId)}</div>
          </div>
          <button type="button" className="btn" onClick={onSignOut}>
            Выйти
          </button>
        </div>
      </header>

      <section className="permissions">
        <h2>Права</h2>
        <ul>
          <li>
            user id <code>{permissions.userId}</code> — к нему привязаны хроника и права
          </li>
          <li>
            своя хроника: чтение {permissions.canReadChronicle ? 'да' : 'нет'}, правка{' '}
            {permissions.canEditChronicle ? 'да' : 'нет'}
          </li>
          <li>чужие записи: недоступны</li>
          <li>
            scope сессии: <code>{session.scopes === '' ? 'не выдан' : session.scopes}</code>
          </li>
        </ul>
      </section>

      <section className="chronicle">
        <h2>Личная хроника</h2>
        <div className="chronicle-form">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Что произошло?"
            rows={3}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleAdd}
            disabled={draft.trim() === ''}
          >
            Добавить запись
          </button>
        </div>
        {entries.length === 0 ? (
          <p className="chronicle-empty">
            Пока пусто. Записи хранятся в этом браузере и привязаны к user id {session.userId}.
          </p>
        ) : (
          <ul className="chronicle-list">
            {entries.map((entry) => (
              <li key={entry.id}>
                <div className="entry-meta">
                  <time dateTime={entry.createdAt}>
                    {new Date(entry.createdAt).toLocaleString()}
                  </time>
                  <button type="button" className="btn-link" onClick={() => remove(entry.id)}>
                    удалить
                  </button>
                </div>
                <p className="entry-text">{entry.text}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="console-footer">
        base path: <code>{BASE_PATH}</code> · <a href={LIVE_URL}>{LIVE_URL}</a>
      </footer>
    </main>
  );
}
