export interface DerivedCacheKey {
  namespace: string;
  key: string;
  sourceHash: string;
  algorithm: string;
}

export interface DerivedCacheStats { entries: number; bytes: number; budgetBytes: number }

interface DerivedRecord extends DerivedCacheKey {
  id: string;
  payload: ArrayBuffer;
  byteLength: number;
  payloadHash: string;
  lastUsed: number;
}

const DB_VERSION = 1;
const STORE = 'derived-data';
const validHash = /^[a-f\d]{64}$/i;

function identity(key: DerivedCacheKey): string {
  if (!key.namespace || !key.key || !validHash.test(key.sourceHash) || !key.algorithm) {
    throw new TypeError('derived cache requires namespace, key, SHA-256 sourceHash and algorithm');
  }
  return JSON.stringify([key.namespace, key.key, key.sourceHash.toLowerCase(), key.algorithm]);
}

function sha256(bytes: BufferSource): Promise<string> {
  return crypto.subtle.digest('SHA-256', bytes).then(value =>
    [...new Uint8Array(value)].map(byte => byte.toString(16).padStart(2, '0')).join(''));
}

/** Bounded persistent cache for reproducible CPU-derived data only.
 * Source asset bytes, authority state and GPU objects never enter IndexedDB.
 */
export class DerivedDataCache {
  private dbPromise?: Promise<IDBDatabase>;

  constructor(private readonly options: { name?: string; budgetBytes: number; factory?: IDBFactory }) {
    if (!Number.isSafeInteger(options.budgetBytes) || options.budgetBytes < 0) throw new RangeError('derived cache budgetBytes');
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    const factory = this.options.factory ?? globalThis.indexedDB;
    if (!factory) return Promise.reject(new Error('IndexedDB unavailable'));
    this.dbPromise = new Promise((resolve, reject) => {
      const request = factory.open(this.options.name ?? 'uw4-derived-cache', DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
      request.onblocked = () => reject(new Error('IndexedDB upgrade blocked'));
    });
    return this.dbPromise;
  }

  async get(key: DerivedCacheKey): Promise<Uint8Array | undefined> {
    const id = identity(key);
    const db = await this.open();
    const record = await new Promise<DerivedRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(id);
      request.onsuccess = () => resolve(request.result as DerivedRecord | undefined);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'));
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB read transaction failed'));
    });
    if (!record || !(record.payload instanceof ArrayBuffer) || record.byteLength !== record.payload.byteLength
      || !validHash.test(record.payloadHash) || await sha256(record.payload) !== record.payloadHash) {
      if (record) await this.deleteById(id, record.payloadHash);
      return undefined;
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const current = store.get(id);
      current.onsuccess = () => {
        const row = current.result as DerivedRecord | undefined;
        // Another runtime may evict or replace the entry while the digest is
        // being calculated. Never resurrect an old row beyond the byte cap.
        if (row && row.payloadHash === record.payloadHash) store.put({ ...row, lastUsed: Date.now() });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB access update failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB access update aborted'));
    });
    return new Uint8Array(record.payload.slice(0));
  }

  async put(key: DerivedCacheKey, value: ArrayBuffer | ArrayBufferView): Promise<boolean> {
    const id = identity(key);
    const bytes = value instanceof ArrayBuffer
      ? new Uint8Array(value.slice(0))
      : new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
    if (bytes.byteLength > this.options.budgetBytes) return false;
    const payload = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(payload).set(bytes);
    const payloadHash = await sha256(payload);
    const db = await this.open();
    return new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const request = store.getAll();
      let accepted = false;
      request.onsuccess = () => {
        const rows = request.result as DerivedRecord[];
        const same = rows.find(row => row.id === id);
        let total = rows.reduce((n, row) => n + (row.id === id ? 0 : row.byteLength), 0);
        const victims = rows.filter(row => row.id !== id).sort((a, b) => a.lastUsed - b.lastUsed);
        while (total + bytes.byteLength > this.options.budgetBytes && victims.length) {
          const victim = victims.shift()!;
          store.delete(victim.id);
          total -= victim.byteLength;
        }
        if (total + bytes.byteLength <= this.options.budgetBytes) {
          store.put({ ...key, sourceHash: key.sourceHash.toLowerCase(), id, payload,
            byteLength: bytes.byteLength, payloadHash, lastUsed: Date.now() } satisfies DerivedRecord);
          accepted = true;
        } else if (same) {
          // A replacement too large for the cache must not leave stale output under its identity.
          store.delete(id);
        }
      };
      request.onerror = () => reject(request.error ?? new Error('IndexedDB cache index failed'));
      tx.oncomplete = () => resolve(accepted);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB cache write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB cache write aborted'));
    });
  }

  async stats(): Promise<DerivedCacheStats> {
    const db = await this.open();
    const rows = await new Promise<DerivedRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result as DerivedRecord[]);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB stats failed'));
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB stats transaction failed'));
    });
    return { entries: rows.length, bytes: rows.reduce((n, row) => n + row.byteLength, 0), budgetBytes: this.options.budgetBytes };
  }

  async clear(namespace?: string): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      if (namespace === undefined) store.clear();
      else {
        const request = store.getAll();
        request.onsuccess = () => {
          for (const row of request.result as DerivedRecord[]) if (row.namespace === namespace) store.delete(row.id);
        };
        request.onerror = () => reject(request.error ?? new Error('IndexedDB namespace scan failed'));
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB clear aborted'));
    });
  }

  close(): void { void this.dbPromise?.then(db => db.close(), () => {}); this.dbPromise = undefined; }

  private async deleteById(id: string, expectedHash: string): Promise<void> {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const current = store.get(id);
      current.onsuccess = () => { if (current.result?.payloadHash === expectedHash) store.delete(id); };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB corrupt-entry deletion failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB corrupt-entry deletion aborted'));
    });
  }
}
