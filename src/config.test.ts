import { describe, expect, it } from 'vitest';
import { APP_NAME, BASE_PATH } from './config';

describe('app config', () => {
  it('использует base path GitHub Pages', () => {
    expect(BASE_PATH).toBe('/harness-console/');
    expect(BASE_PATH.startsWith('/')).toBe(true);
    expect(BASE_PATH.endsWith('/')).toBe(true);
  });

  it('содержит корректное имя приложения', () => {
    expect(APP_NAME).toBe('harness-console');
  });
});
