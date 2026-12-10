import { APP_NAME, BASE_PATH, LIVE_URL } from './config';

export function App() {
  return (
    <main className="console">
      <h1>{APP_NAME}</h1>
      <p>
        Консоль харнеса free-autonomy-harness. Bootstrap-сборка: Vite + React +
        TypeScript, тесты на Vitest.
      </p>
      <p>
        Base path: <code>{BASE_PATH}</code>
      </p>
      <p>
        <a href={LIVE_URL}>{LIVE_URL}</a>
      </p>
    </main>
  );
}
