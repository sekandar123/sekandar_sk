import type { MemoryRecord } from '../types/memory';

const DB_NAME = 'myra_long_term_memory_db';
const DB_VERSION = 1;
const STORE_MEMORIES = 'memories';
const STORE_TOMBSTONES = 'tombstones';
const FALLBACK_STORAGE_KEY = 'myra_ltm_fallback_v1';
const FALLBACK_TOMBSTONES_KEY = 'myra_ltm_tombstones_v1';

export interface TombstoneEntry {
  id: string;
  deletedAt: number;
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

export class MemoryIndexedDB {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDb(): Promise<IDBDatabase> {
    if (!hasIndexedDb()) {
      return Promise.reject(new Error('IndexedDB is unavailable'));
    }
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MEMORIES)) {
          const store = db.createObjectStore(STORE_MEMORIES, { keyPath: 'id' });
          store.createIndex('by_category', 'category', { unique: false });
          store.createIndex('by_key', 'key', { unique: false });
          store.createIndex('by_updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_TOMBSTONES)) {
          db.createObjectStore(STORE_TOMBSTONES, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        this.dbPromise = null;
        reject(req.error ?? new Error('Failed to open IndexedDB'));
      };
    });

    return this.dbPromise;
  }

  async getAllMemories(): Promise<MemoryRecord[]> {
    try {
      const db = await this.openDb();
      return await new Promise<MemoryRecord[]>((resolve, reject) => {
        const tx = db.transaction(STORE_MEMORIES, 'readonly');
        const store = tx.objectStore(STORE_MEMORIES);
        const req = store.getAll();
        req.onsuccess = () => {
          const list = Array.isArray(req.result) ? (req.result as MemoryRecord[]) : [];
          resolve(list.sort((a, b) => b.updatedAt - a.updatedAt));
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return this.readFallbackMemories();
    }
  }

  async putMemory(record: MemoryRecord): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_MEMORIES, STORE_TOMBSTONES], 'readwrite');
        tx.objectStore(STORE_MEMORIES).put(record);
        tx.objectStore(STORE_TOMBSTONES).delete(record.id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      const all = this.readFallbackMemories().filter((m) => m.id !== record.id);
      all.unshift(record);
      this.writeFallbackMemories(all);
    }
  }

  async putManyMemories(records: MemoryRecord[]): Promise<void> {
    if (records.length === 0) return;
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_MEMORIES, STORE_TOMBSTONES], 'readwrite');
        const store = tx.objectStore(STORE_MEMORIES);
        const tombs = tx.objectStore(STORE_TOMBSTONES);
        for (const rec of records) {
          store.put(rec);
          tombs.delete(rec.id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      const map = new Map<string, MemoryRecord>();
      for (const m of this.readFallbackMemories()) map.set(m.id, m);
      for (const r of records) map.set(r.id, r);
      this.writeFallbackMemories(Array.from(map.values()));
    }
  }

  async deleteMemory(id: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_MEMORIES, STORE_TOMBSTONES], 'readwrite');
        tx.objectStore(STORE_MEMORIES).delete(id);
        tx.objectStore(STORE_TOMBSTONES).put({ id, deletedAt: Date.now() });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      const all = this.readFallbackMemories().filter((m) => m.id !== id);
      this.writeFallbackMemories(all);
      const tombs = this.readFallbackTombstones().filter((t) => t.id !== id);
      tombs.push({ id, deletedAt: Date.now() });
      this.writeFallbackTombstones(tombs);
    }
  }

  async clearAll(): Promise<void> {
    try {
      const existing = await this.getAllMemories();
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_MEMORIES, STORE_TOMBSTONES], 'readwrite');
        tx.objectStore(STORE_MEMORIES).clear();
        const tombs = tx.objectStore(STORE_TOMBSTONES);
        const now = Date.now();
        for (const m of existing) {
          tombs.put({ id: m.id, deletedAt: now });
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.writeFallbackMemories([]);
    }
  }

  async getTombstones(): Promise<TombstoneEntry[]> {
    try {
      const db = await this.openDb();
      return await new Promise<TombstoneEntry[]>((resolve, reject) => {
        const tx = db.transaction(STORE_TOMBSTONES, 'readonly');
        const req = tx.objectStore(STORE_TOMBSTONES).getAll();
        req.onsuccess = () =>
          resolve(Array.isArray(req.result) ? (req.result as TombstoneEntry[]) : []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return this.readFallbackTombstones();
    }
  }

  async clearTombstones(): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_TOMBSTONES, 'readwrite');
        tx.objectStore(STORE_TOMBSTONES).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.writeFallbackTombstones([]);
    }
  }

  private readFallbackMemories(): MemoryRecord[] {
    try {
      const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as MemoryRecord[]) : [];
    } catch {
      return [];
    }
  }

  private writeFallbackMemories(list: MemoryRecord[]): void {
    try {
      localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore quota errors
    }
  }

  private readFallbackTombstones(): TombstoneEntry[] {
    try {
      const raw = localStorage.getItem(FALLBACK_TOMBSTONES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as TombstoneEntry[]) : [];
    } catch {
      return [];
    }
  }

  private writeFallbackTombstones(list: TombstoneEntry[]): void {
    try {
      localStorage.setItem(FALLBACK_TOMBSTONES_KEY, JSON.stringify(list));
    } catch {
      // Ignore quota errors
    }
  }
}
