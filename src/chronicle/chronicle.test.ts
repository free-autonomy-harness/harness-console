import { describe, expect, it } from 'vitest';
import { ChronicleStore } from './chronicle';
import { memoryStore } from '../auth/storage';

const t = (iso: string): Date => new Date(iso);

describe('ChronicleStore', () => {
  it('записи изолированы по GitHub user id', () => {
    const store = new ChronicleStore(memoryStore());
    store.add(1, 'запись A', t('2026-12-01T10:00:00Z'));
    store.add(2, 'запись B', t('2026-12-02T10:00:00Z'));
    expect(store.list(1).map((entry) => entry.text)).toEqual(['запись A']);
    expect(store.list(2).map((entry) => entry.text)).toEqual(['запись B']);
    expect(store.list(3)).toEqual([]);
  });

  it('список идёт от новых к старым', () => {
    const store = new ChronicleStore(memoryStore());
    store.add(5, 'первая', t('2026-12-01T08:00:00Z'));
    store.add(5, 'вторая', t('2026-12-01T09:00:00Z'));
    store.add(5, 'третья', t('2026-12-01T07:30:00Z'));
    expect(store.list(5).map((entry) => entry.text)).toEqual(['вторая', 'первая', 'третья']);
  });

  it('каждая запись привязана к user id владельца', () => {
    const store = new ChronicleStore(memoryStore());
    const entry = store.add(7, 'текст', t('2026-12-03T00:00:00Z'));
    expect(entry).not.toBeNull();
    expect(entry?.userId).toBe(7);
  });

  it('пустой текст отклоняется, длинный обрезается', () => {
    const store = new ChronicleStore(memoryStore());
    expect(store.add(1, '   ')).toBeNull();
    const entry = store.add(1, `x${'y'.repeat(3000)}`);
    expect(entry?.text.length).toBe(2000);
  });

  it('remove удаляет только свою запись у своего user id', () => {
    const store = new ChronicleStore(memoryStore());
    const own = store.add(1, 'своя', t('2026-12-01T00:00:00Z'));
    const foreign = store.add(2, 'чужая', t('2026-12-01T00:00:00Z'));
    expect(own).not.toBeNull();
    expect(foreign).not.toBeNull();
    expect(store.remove(1, foreign!.id)).toBe(false);
    expect(store.remove(1, own!.id)).toBe(true);
    expect(store.list(1)).toEqual([]);
    expect(store.list(2)).toHaveLength(1);
  });

  it('данные переживают пересоздание store на том же хранилище', () => {
    const backend = memoryStore();
    const first = new ChronicleStore(backend);
    first.add(11, 'сохранено', t('2026-12-05T00:00:00Z'));
    const second = new ChronicleStore(backend);
    expect(second.list(11).map((entry) => entry.text)).toEqual(['сохранено']);
  });

  it('битый JSON в хранилище не роняет чтение', () => {
    const backend = memoryStore();
    backend.set('chronicle:13', '{oops');
    const store = new ChronicleStore(backend);
    expect(store.list(13)).toEqual([]);
  });
});
