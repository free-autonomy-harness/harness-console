import { describe, expect, it } from 'vitest';
import { ownsEntry, permissionsFor } from './permissions';
import type { Session } from './auth/types';

const session: Session = {
  userId: 42,
  login: 'octo',
  name: null,
  avatarUrl: null,
  accessToken: 'tok-1',
  scopes: 'read:user',
  createdAt: '2026-12-10T10:00:00.000Z',
};

describe('permissionsFor', () => {
  it('гость не имеет доступа к хронике', () => {
    expect(permissionsFor(null)).toEqual({
      userId: null,
      canReadChronicle: false,
      canEditChronicle: false,
    });
  });

  it('права привязаны к user id сессии', () => {
    expect(permissionsFor(session)).toEqual({
      userId: 42,
      canReadChronicle: true,
      canEditChronicle: true,
    });
  });
});

describe('ownsEntry', () => {
  it('владелец определяется по user id, а не по логину', () => {
    expect(ownsEntry(session, 42)).toBe(true);
    expect(ownsEntry(session, 43)).toBe(false);
    expect(ownsEntry(null, 42)).toBe(false);
  });
});
