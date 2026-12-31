import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreOfflineError,
  onOwnerAuthChanged,
  OperationType,
  signInWithGoogle,
  signOutOwner,
} from '../firebase';
import {
  MEMORY_CATEGORY_META,
  VALID_MEMORY_CATEGORIES,
  type MemoryCategory,
  type MemoryLanguage,
  type MemoryPolarity,
  type MemoryRecord,
  type MemorySaveInput,
  type MemorySaveResult,
  type MemorySearchQuery,
  type MemorySnapshot,
  type MemorySource,
} from '../types/memory';
import { MemoryIndexedDB } from './MemoryIndexedDB';
import {
  detectSensitiveSecret,
  isTemporaryStatement,
  normalizeSlug,
  requiresSensitiveConfirmation,
  sanitizeMemoryInput,
} from './MemorySecurity';

type MemoryListener = (snapshot: MemorySnapshot) => void;

const MEMORY_CONSENT_KEY = 'myra_memory_consent_v1';

function readStoredMemoryConsent(): boolean {
  try {
    return localStorage.getItem(MEMORY_CONSENT_KEY) !== 'false';
  } catch {
    return true;
  }
}

const BILINGUAL_QUERY_EXPANSIONS: Array<string[]> = [
  ['food', 'dish', 'eat', 'meal', 'drink', 'beverage', 'spicy', 'sweet', 'khana', 'khabar', 'খাবার', 'খেতে', 'পানীয়', 'বিরিয়ানি', 'biryani'],
  ['color', 'colour', 'shade', 'rang', 'rong', 'রঙ', 'রং', 'কালো', 'black', 'white', 'blue', 'red'],
  ['cloth', 'clothes', 'clothing', 'outfit', 'dress', 'wear', 'fashion', 'style', 'পোশাক', 'জামা', 'কাপড়', 'পরা'],
  ['hobby', 'hobbies', 'interest', 'music', 'song', 'sport', 'game', 'read', 'শখ', 'আগ্রহ', 'গান', 'খেলা'],
  ['routine', 'schedule', 'daily', 'morning', 'night', 'sleep', 'work', 'রুটিন', 'সময়', 'সকাল', 'রাত'],
  ['date', 'birthday', 'anniversary', 'born', 'day', 'জন্মদিন', 'তারিখ', 'দিন'],
  ['goal', 'goals', 'project', 'career', 'learn', 'plan', 'লক্ষ্য', 'প্রজেক্ট', 'পরিকল্পনা'],
  ['conversation', 'discussed', 'decision', 'talked', 'meeting', 'আলোচনা', 'সিদ্ধান্ত', 'কথা'],
  ['language', 'speak', 'style', 'tone', 'ভাষা', 'কথা'],
  ['name', 'personal', 'owner', 'hometown', 'family', 'পরিচয়', 'নাম', 'বাড়ি'],
];

function expandQueryTokens(rawQuery: string): string[] {
  const baseTokens = rawQuery
    .toLowerCase()
    .split(/[\s,.;:!?()[\]{}"'\/\\|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const expanded = new Set<string>(baseTokens);

  for (const tok of baseTokens) {
    for (const group of BILINGUAL_QUERY_EXPANSIONS) {
      if (group.some((item) => item === tok || item.includes(tok) || tok.includes(item))) {
        for (const syn of group) {
          expanded.add(syn);
        }
      }
    }
  }
  return Array.from(expanded);
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    val &&
    typeof val === 'object' &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function parseCloudMemoryDoc(raw: Record<string, unknown>, docId: string, uid: string): MemoryRecord | null {
  const category = VALID_MEMORY_CATEGORIES.includes(raw.category as MemoryCategory)
    ? (raw.category as MemoryCategory)
    : null;
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const value = typeof raw.value === 'string' ? raw.value.trim() : '';
  if (!category || !title || !value) return null;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : docId,
    ownerUid: typeof raw.ownerUid === 'string' && raw.ownerUid ? raw.ownerUid : uid,
    category,
    key: typeof raw.key === 'string' && raw.key ? raw.key : normalizeSlug(`${category}_${title}`),
    title,
    value,
    summary: typeof raw.summary === 'string' && raw.summary ? raw.summary : `${title}: ${value}`,
    polarity: (['like', 'dislike', 'neutral', 'goal', 'fact'].includes(String(raw.polarity))
      ? raw.polarity
      : 'fact') as MemoryPolarity,
    language: (['English', 'Bengali', 'Hindi'].includes(String(raw.language))
      ? raw.language
      : 'English') as MemoryLanguage,
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === 'string').slice(0, 8)
      : [],
    source: (['voice', 'chat', 'manual', 'summary'].includes(String(raw.source))
      ? raw.source
      : 'manual') as MemorySource,
    confidence:
      typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)
        ? raw.confidence
        : 0.95,
    createdAt: toMillis(raw.createdAt),
    updatedAt: toMillis(raw.updatedAt),
  };
}

export class MemoryService {
  private idb = new MemoryIndexedDB();
  private listeners = new Set<MemoryListener>();
  private cloudUnsubscribe: Unsubscribe | null = null;
  private authUnsubscribe: (() => void) | null = null;
  private cloudKnownIds = new Set<string>();
  private readyPromise: Promise<void>;

  private snapshot: MemorySnapshot = {
    initialized: false,
    consentEnabled: readStoredMemoryConsent(),
    memories: [],
    auth: {
      authReady: false,
      signedIn: false,
      uid: null,
      email: null,
      displayName: null,
      emailVerified: false,
      cloudStatus: 'local_only',
      cloudError: null,
      lastSyncedAt: null,
    },
  };

  constructor() {
    this.readyPromise = this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    const localMemories = await this.idb.getAllMemories();
    this.snapshot = {
      ...this.snapshot,
      initialized: true,
      memories: localMemories,
    };
    this.emit();

    this.authUnsubscribe = onOwnerAuthChanged((user) => {
      if (user) {
        this.snapshot = {
          ...this.snapshot,
          auth: {
            authReady: true,
            signedIn: true,
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            emailVerified: user.emailVerified,
            cloudStatus: user.emailVerified ? 'syncing' : 'error',
            cloudError: user.emailVerified
              ? null
              : 'Please use a verified Google email account for cloud memory sync.',
            lastSyncedAt: this.snapshot.auth.lastSyncedAt,
          },
        };
        this.emit();
        if (user.emailVerified) {
          void this.startCloudSync(user.uid);
        }
      } else {
        this.stopCloudSync();
        this.snapshot = {
          ...this.snapshot,
          auth: {
            authReady: true,
            signedIn: false,
            uid: null,
            email: null,
            displayName: null,
            emailVerified: false,
            cloudStatus: 'local_only',
            cloudError: null,
            lastSyncedAt: null,
          },
        };
        this.emit();
      }
    });
  }

  async waitUntilReady(timeoutMs = 1500): Promise<void> {
    await Promise.race([
      this.readyPromise,
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  subscribe(listener: MemoryListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): MemorySnapshot {
    return this.snapshot;
  }

  getMemories(): MemoryRecord[] {
    return this.snapshot.memories;
  }

  getMemoryConsent(): boolean {
    return this.snapshot.consentEnabled;
  }

  setMemoryConsent(enabled: boolean): void {
    try {
      localStorage.setItem(MEMORY_CONSENT_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    if (this.snapshot.consentEnabled !== enabled) {
      this.snapshot = {
        ...this.snapshot,
        consentEnabled: enabled,
      };
      this.emit();
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  async signInOwner(): Promise<{ ok: boolean; error?: string }> {
    try {
      await signInWithGoogle();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      return { ok: false, error: msg };
    }
  }

  async signOutOwnerAccount(): Promise<void> {
    this.stopCloudSync();
    await signOutOwner();
  }

  private stopCloudSync(): void {
    if (this.cloudUnsubscribe) {
      this.cloudUnsubscribe();
      this.cloudUnsubscribe = null;
    }
    this.cloudKnownIds.clear();
  }

  private async startCloudSync(uid: string): Promise<void> {
    this.stopCloudSync();
    const colPath = `users/${uid}/memories`;

    try {
      // 1. One-time initial merge: honor offline tombstones & upload local-only memories
      const [localMemories, tombstones, cloudSnap] = await Promise.all([
        this.idb.getAllMemories(),
        this.idb.getTombstones(),
        getDocs(query(collection(db, colPath), where('ownerUid', '==', uid), limit(250))),
      ]);

      const tombstoneMap = new Map(tombstones.map((t) => [t.id, t.deletedAt]));
      const cloudMap = new Map<string, MemoryRecord>();
      cloudSnap.forEach((docSnap) => {
        const parsed = parseCloudMemoryDoc(
          docSnap.data() as Record<string, unknown>,
          docSnap.id,
          uid
        );
        if (parsed) {
          this.cloudKnownIds.add(parsed.id);
          cloudMap.set(parsed.id, parsed);
        }
      });

      const batch = writeBatch(db);
      let batchOps = 0;

      // Apply pending local deletes against cloud
      for (const tomb of tombstones) {
        const cloudItem = cloudMap.get(tomb.id);
        if (cloudItem && tomb.deletedAt >= cloudItem.updatedAt && batchOps < 400) {
          batch.delete(doc(db, colPath, tomb.id));
          cloudMap.delete(tomb.id);
          this.cloudKnownIds.delete(tomb.id);
          batchOps++;
        }
      }

      // Push local memories that don't exist on cloud or are newer locally
      for (const localItem of localMemories) {
        const tombAt = tombstoneMap.get(localItem.id);
        if (tombAt && tombAt >= localItem.updatedAt) continue;

        const upgraded: MemoryRecord = {
          ...localItem,
          ownerUid: uid,
        };
        const cloudItem = cloudMap.get(localItem.id);
        if (!cloudItem && batchOps < 400) {
          const ref = doc(db, colPath, upgraded.id);
          batch.set(ref, {
            id: upgraded.id,
            ownerUid: uid,
            category: upgraded.category,
            key: upgraded.key,
            title: upgraded.title,
            value: upgraded.value,
            summary: upgraded.summary,
            polarity: upgraded.polarity,
            language: upgraded.language,
            tags: upgraded.tags,
            source: upgraded.source,
            confidence: upgraded.confidence,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          cloudMap.set(upgraded.id, upgraded);
          this.cloudKnownIds.add(upgraded.id);
          batchOps++;
        } else if (cloudItem && upgraded.updatedAt > cloudItem.updatedAt + 1000 && batchOps < 400) {
          const ref = doc(db, colPath, upgraded.id);
          batch.update(ref, {
            category: upgraded.category,
            key: upgraded.key,
            title: upgraded.title,
            value: upgraded.value,
            summary: upgraded.summary,
            polarity: upgraded.polarity,
            language: upgraded.language,
            tags: upgraded.tags,
            confidence: upgraded.confidence,
            updatedAt: serverTimestamp(),
          });
          cloudMap.set(upgraded.id, upgraded);
          batchOps++;
        }
      }

      if (batchOps > 0) {
        await batch.commit();
      }
      await this.idb.clearTombstones();

      const mergedList = Array.from(cloudMap.values()).sort(
        (a, b) => b.updatedAt - a.updatedAt
      );
      await this.idb.putManyMemories(mergedList);
      this.snapshot = {
        ...this.snapshot,
        memories: mergedList,
        auth: {
          ...this.snapshot.auth,
          cloudStatus: 'synced',
          cloudError: null,
          lastSyncedAt: Date.now(),
        },
      };
      this.emit();
    } catch (error) {
      if (isFirestoreOfflineError(error)) {
        this.snapshot = {
          ...this.snapshot,
          auth: {
            ...this.snapshot.auth,
            cloudStatus: 'local_only',
            cloudError: 'Cloud Firestore is temporarily unreachable. Using local memory until online.',
          },
        };
        this.emit();
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        this.snapshot = {
          ...this.snapshot,
          auth: {
            ...this.snapshot.auth,
            cloudStatus: 'error',
            cloudError: wrapped instanceof Error ? wrapped.message : 'Cloud sync failed.',
          },
        };
        this.emit();
      }
      return;
    }

    // 2. Attach live listener for real-time cross-device updates (laptop <-> mobile)
    const liveQuery = query(
      collection(db, colPath),
      where('ownerUid', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(250)
    );

    this.cloudUnsubscribe = onSnapshot(
      liveQuery,
      (snap) => {
        const nextList: MemoryRecord[] = [];
        this.cloudKnownIds.clear();
        snap.forEach((docSnap) => {
          const parsed = parseCloudMemoryDoc(
            docSnap.data() as Record<string, unknown>,
            docSnap.id,
            uid
          );
          if (parsed) {
            this.cloudKnownIds.add(parsed.id);
            nextList.push(parsed);
          }
        });
        nextList.sort((a, b) => b.updatedAt - a.updatedAt);

        void this.idb.putManyMemories(nextList);
        this.snapshot = {
          ...this.snapshot,
          memories: nextList,
          auth: {
            ...this.snapshot.auth,
            cloudStatus: 'synced',
            cloudError: null,
            lastSyncedAt: Date.now(),
          },
        };
        this.emit();
      },
      (error) => {
        if (isFirestoreOfflineError(error)) {
          this.snapshot = {
            ...this.snapshot,
            auth: {
              ...this.snapshot.auth,
              cloudStatus: 'local_only',
              cloudError: 'Cloud Firestore is temporarily unreachable. Using local memory until online.',
            },
          };
          this.emit();
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, colPath);
        } catch (wrapped) {
          this.snapshot = {
            ...this.snapshot,
            auth: {
              ...this.snapshot.auth,
              cloudStatus: 'error',
              cloudError: wrapped instanceof Error ? wrapped.message : 'Cloud listener error.',
            },
          };
          this.emit();
        }
      }
    );
  }

  private async syncRecordToCloud(
    record: MemoryRecord,
    isUpdate: boolean
  ): Promise<void> {
    const { signedIn, uid, emailVerified } = this.snapshot.auth;
    if (!signedIn || !uid || !emailVerified) return;

    const path = `users/${uid}/memories/${record.id}`;
    const docRef = doc(db, `users/${uid}/memories`, record.id);

    try {
      if (isUpdate && this.cloudKnownIds.has(record.id)) {
        await updateDoc(docRef, {
          category: record.category,
          key: record.key,
          title: record.title,
          value: record.value,
          summary: record.summary,
          polarity: record.polarity,
          language: record.language,
          tags: record.tags,
          confidence: record.confidence,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          id: record.id,
          ownerUid: uid,
          category: record.category,
          key: record.key,
          title: record.title,
          value: record.value,
          summary: record.summary,
          polarity: record.polarity,
          language: record.language,
          tags: record.tags,
          source: record.source,
          confidence: record.confidence,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        this.cloudKnownIds.add(record.id);
      }
      this.snapshot = {
        ...this.snapshot,
        auth: {
          ...this.snapshot.auth,
          cloudStatus: 'synced',
          cloudError: null,
          lastSyncedAt: Date.now(),
        },
      };
      this.emit();
    } catch (error) {
      handleFirestoreError(
        error,
        isUpdate ? OperationType.UPDATE : OperationType.CREATE,
        path
      );
    }
  }

  async saveMemory(input: MemorySaveInput): Promise<MemorySaveResult> {
    await this.readyPromise;
    if (!this.snapshot.consentEnabled && input.source !== 'manual') {
      return {
        ok: false,
        blockedReason: 'consent_disabled',
        error: 'Automatic memory saving is paused by the owner.',
      };
    }
    const rawCombined = `${input.title ?? ''} ${input.value ?? ''} ${input.summary ?? ''}`.trim();
    if (!input.value?.trim()) {
      return {
        ok: false,
        blockedReason: 'invalid_input',
        error: 'Memory value cannot be empty.',
      };
    }

    const secretCheck = detectSensitiveSecret(rawCombined);
    if (secretCheck.blocked) {
      return {
        ok: false,
        blockedReason: 'sensitive_secret',
        error: secretCheck.reason,
      };
    }

    if (input.source !== 'manual' && isTemporaryStatement(rawCombined)) {
      return {
        ok: false,
        blockedReason: 'temporary_statement',
        error: 'Skipped temporary or one-time statement rather than saving it permanently.',
      };
    }

    if (
      input.source !== 'manual' &&
      !input.forceSensitive &&
      requiresSensitiveConfirmation(rawCombined)
    ) {
      return {
        ok: false,
        blockedReason: 'needs_confirmation',
        error: 'This sounds like sensitive personal information. Ask the owner to confirm before saving.',
      };
    }

    const ownerUid =
      this.snapshot.auth.signedIn && this.snapshot.auth.uid
        ? this.snapshot.auth.uid
        : 'local_owner';

    const candidateKey = normalizeSlug(
      input.key ||
        `${input.category}_${input.title}_${input.polarity === 'dislike' ? 'dislike' : ''}`,
      input.category,
      80
    );
    const normalizedVal = input.value.trim().toLowerCase();

    const existingMatch = this.snapshot.memories.find(
      (m) =>
        m.key === candidateKey ||
        (m.category === input.category &&
          (m.value.trim().toLowerCase() === normalizedVal ||
            m.title.trim().toLowerCase() === input.title.trim().toLowerCase()))
    );

    const record = sanitizeMemoryInput(input, ownerUid, existingMatch);
    await this.idb.putMemory(record);

    const nextList = [
      record,
      ...this.snapshot.memories.filter((m) => m.id !== record.id),
    ].sort((a, b) => b.updatedAt - a.updatedAt);

    this.snapshot = {
      ...this.snapshot,
      memories: nextList,
    };
    this.emit();

    try {
      await this.syncRecordToCloud(record, Boolean(existingMatch));
    } catch (err) {
      this.snapshot = {
        ...this.snapshot,
        auth: {
          ...this.snapshot.auth,
          cloudStatus: 'error',
          cloudError: err instanceof Error ? err.message : 'Cloud sync error',
        },
      };
      this.emit();
    }

    return {
      ok: true,
      action: existingMatch ? 'updated' : 'created',
      memory: record,
    };
  }

  async updateMemoryById(
    id: string,
    patch: Partial<Pick<MemoryRecord, 'category' | 'title' | 'value' | 'summary' | 'polarity'>>
  ): Promise<MemorySaveResult> {
    await this.readyPromise;
    const existing = this.snapshot.memories.find((m) => m.id === id);
    if (!existing) {
      return {
        ok: false,
        blockedReason: 'invalid_input',
        error: 'Memory entry not found.',
      };
    }

    const nextCombined = `${patch.title ?? existing.title} ${patch.value ?? existing.value} ${patch.summary ?? ''}`;
    const secretCheck = detectSensitiveSecret(nextCombined);
    if (secretCheck.blocked) {
      return {
        ok: false,
        blockedReason: 'sensitive_secret',
        error: secretCheck.reason,
      };
    }

    const updated = sanitizeMemoryInput(
      {
        category: patch.category ?? existing.category,
        key: existing.key,
        title: patch.title ?? existing.title,
        value: patch.value ?? existing.value,
        summary: patch.summary,
        polarity: patch.polarity ?? existing.polarity,
        language: existing.language,
        source: existing.source,
        confidence: existing.confidence,
      },
      existing.ownerUid,
      existing
    );

    await this.idb.putMemory(updated);
    this.snapshot = {
      ...this.snapshot,
      memories: [
        updated,
        ...this.snapshot.memories.filter((m) => m.id !== updated.id),
      ].sort((a, b) => b.updatedAt - a.updatedAt),
    };
    this.emit();

    try {
      await this.syncRecordToCloud(updated, true);
    } catch (err) {
      this.snapshot = {
        ...this.snapshot,
        auth: {
          ...this.snapshot.auth,
          cloudStatus: 'error',
          cloudError: err instanceof Error ? err.message : 'Cloud sync error',
        },
      };
      this.emit();
    }

    return { ok: true, action: 'updated', memory: updated };
  }

  async updateMemoryByQuery(
    targetQueryOrKey: string,
    newValue: string,
    newTitle?: string,
    category?: MemoryCategory
  ): Promise<MemorySaveResult> {
    await this.readyPromise;
    if (!this.snapshot.consentEnabled) {
      return {
        ok: false,
        blockedReason: 'consent_disabled',
        error: 'Automatic memory saving is paused by the owner.',
      };
    }
    const matches = this.searchMemories({
      query: targetQueryOrKey,
      category: category ?? 'all',
      limit: 5,
    });

    if (matches.length > 0) {
      return this.updateMemoryById(matches[0].id, {
        value: newValue,
        ...(newTitle ? { title: newTitle } : {}),
        ...(category ? { category } : {}),
      });
    }

    return this.saveMemory({
      category: category ?? 'personal_info',
      key: normalizeSlug(targetQueryOrKey, category ?? 'personal_info'),
      title: newTitle || targetQueryOrKey,
      value: newValue,
      polarity: 'fact',
      source: 'voice',
    });
  }

  async deleteMemory(id: string): Promise<{ ok: boolean }> {
    await this.readyPromise;
    await this.idb.deleteMemory(id);
    this.snapshot = {
      ...this.snapshot,
      memories: this.snapshot.memories.filter((m) => m.id !== id),
    };
    this.emit();

    const { signedIn, uid, emailVerified } = this.snapshot.auth;
    if (signedIn && uid && emailVerified && this.cloudKnownIds.has(id)) {
      const path = `users/${uid}/memories/${id}`;
      try {
        await deleteDoc(doc(db, `users/${uid}/memories`, id));
        this.cloudKnownIds.delete(id);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }
    return { ok: true };
  }

  async deleteMemoryByQuery(
    targetQuery: string,
    category?: MemoryCategory
  ): Promise<{ ok: boolean; deletedCount: number; deletedTitles: string[] }> {
    await this.readyPromise;
    const matches = this.searchMemories({
      query: targetQuery,
      category: category ?? 'all',
      limit: 5,
    });
    if (matches.length === 0) {
      return { ok: false, deletedCount: 0, deletedTitles: [] };
    }
    const target = matches[0];
    await this.deleteMemory(target.id);
    return {
      ok: true,
      deletedCount: 1,
      deletedTitles: [`${target.title}: ${target.value}`],
    };
  }

  async clearAllMemories(): Promise<void> {
    await this.readyPromise;
    const existingIds = this.snapshot.memories.map((m) => m.id);
    await this.idb.clearAll();
    this.snapshot = {
      ...this.snapshot,
      memories: [],
    };
    this.emit();

    const { signedIn, uid, emailVerified } = this.snapshot.auth;
    if (signedIn && uid && emailVerified && existingIds.length > 0) {
      const colPath = `users/${uid}/memories`;
      try {
        const batch = writeBatch(db);
        let ops = 0;
        for (const id of existingIds) {
          if (this.cloudKnownIds.has(id) && ops < 400) {
            batch.delete(doc(db, colPath, id));
            ops++;
          }
        }
        if (ops > 0) {
          await batch.commit();
        }
        this.cloudKnownIds.clear();
        await this.idb.clearTombstones();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, colPath);
      }
    }
  }

  searchMemories(params: MemorySearchQuery = {}): MemoryRecord[] {
    const { query: rawQ = '', category = 'all', limit: maxItems = 15 } = params;
    const pool =
      category && category !== 'all'
        ? this.snapshot.memories.filter((m) => m.category === category)
        : this.snapshot.memories;

    const cleanQ = rawQ.trim();
    if (!cleanQ) {
      return pool.slice(0, maxItems);
    }

    const tokens = expandQueryTokens(cleanQ);
    const scored = pool
      .map((item) => {
        const haystack =
          `${item.key} ${item.title} ${item.value} ${item.summary} ${item.category} ${item.tags.join(' ')}`.toLowerCase();
        let score = 0;
        if (haystack.includes(cleanQ.toLowerCase())) score += 12;
        if (item.key === normalizeSlug(cleanQ)) score += 15;
        for (const tok of tokens) {
          if (haystack.includes(tok)) {
            score += tok.length >= 4 ? 3 : 1.5;
          }
        }
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt);

    if (scored.length > 0) {
      return scored.slice(0, maxItems).map((s) => s.item);
    }
    return category !== 'all' ? pool.slice(0, maxItems) : [];
  }

  buildPromptSummary(maxItems = 35): string {
    const list = this.snapshot.memories.slice(0, maxItems);
    if (list.length === 0) {
      return 'No personal preferences or memories have been saved yet.';
    }
    return list
      .map(
        (m) =>
          `[${MEMORY_CATEGORY_META[m.category].shortLabel}${m.polarity === 'dislike' ? ' · Dislikes' : ''}] ${m.title}: ${m.value}`
      )
      .join('\n');
  }

  exportMemoriesJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'MYRA AI Long-Term Memory',
        count: this.snapshot.memories.length,
        memories: this.snapshot.memories,
      },
      null,
      2
    );
  }

  destroy(): void {
    this.stopCloudSync();
    if (this.authUnsubscribe) {
      this.authUnsubscribe();
      this.authUnsubscribe = null;
    }
    this.listeners.clear();
  }
}

export const memoryService = new MemoryService();
