import type { KVStore } from '../auth/storage';
import { browserLocalStore, prefixedStore } from '../auth/storage';

export interface ChronicleEntry {
  id: string;
  /** Записи навсегда привязаны к GitHub user id владельца. */
  userId: number;
  text: string;
  createdAt: string;
}

const MAX_TEXT_LENGTH = 2000;

function chronicleKey(userId: number): string {
  return `chronicle:${userId}`;
}

/** Личная хроника: записи одного пользователя изолированы от записей других. */
export class ChronicleStore {
  private readonly store: KVStore;

  constructor(store: KVStore = prefixedStore(browserLocalStore())) {
    this.store = store;
  }

  /** Записи владельца, от новых к старым. */
  list(userId: number): ChronicleEntry[] {
    const entries = this.read(userId);
    return [...entries].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  }

  /** Добавляет запись владельцу; пустой текст отклоняется. */
  add(userId: number, text: string, now: Date = new Date()): ChronicleEntry | null {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    const entry: ChronicleEntry = {
      id: newId(),
      userId,
      text: trimmed.slice(0, MAX_TEXT_LENGTH),
      createdAt: now.toISOString(),
    };
    const entries = this.read(userId);
    entries.push(entry);
    this.write(userId, entries);
    return entry;
  }

  /** Удалять можно только записи своего user id; чужой ключ вернёт false. */
  remove(userId: number, entryId: string): boolean {
    const entries = this.read(userId);
    const next = entries.filter((entry) => entry.id !== entryId);
    if (next.length === entries.length) return false;
    this.write(userId, next);
    return true;
  }

  private read(userId: number): ChronicleEntry[] {
    const raw = this.store.get(chronicleKey(userId));
    if (raw === null) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
    } catch {
      return [];
    }
  }

  private write(userId: number, entries: ChronicleEntry[]): void {
    this.store.set(chronicleKey(userId), JSON.stringify(entries));
  }
}

function isEntry(value: unknown): value is ChronicleEntry {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.userId === 'number' &&
    typeof record.text === 'string' &&
    typeof record.createdAt === 'string'
  );
}

export function newId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') {
    return cryptoRef.randomUUID();
  }
  return `entry-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
