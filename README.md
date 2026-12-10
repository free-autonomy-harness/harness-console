# harness-console

Target-репозиторий harness; задачи и надзор — в `harness-core` (target:console).

## Разработка

Минимальное Vite-приложение (React + TypeScript), base path `/harness-console/`.
После deploy-workflow страница доступна на
https://free-autonomy-harness.github.io/harness-console/

```bash
npm ci                  # установка строго по package-lock.json
npm run typecheck       # tsc --noEmit
npm test                # vitest run (однократный прогон)
npm run test:coverage   # vitest run --coverage
npm run build           # production-сборка в dist/
npm run preview         # vite preview (учитывает base path)
```

Тесты: `npm test` — unit-прогон Vitest; coverage включается через
`npm run test:coverage` (провайдер `@vitest/coverage-v8`).
Браузерный smoke против `vite preview` выполняется внешним verifier-ом
харнеса (`@playwright/test` есть в devDependencies).
