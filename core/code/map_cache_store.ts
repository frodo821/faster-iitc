/**
 * @file A store in IndexedDB for an IITC.map.Cache, so that map data tiles outlive a restart
 * (see IITC.map.Cache#attachStore).
 */

/** An entry of a store's index: when the entry was stored, until when it is fresh, and its size in characters. */
export interface StoredMeta {
  time: number;
  expire: number;
  size: number;
}

/** The data of a stored entry. */
export interface StoredEntry {
  key: string;
  dataStr: string;
}

/** What a cache keeps its entries in, beyond its memory and across restarts. */
export interface CacheStore {
  /** The index of every entry. */
  loadIndex(): Promise<Array<StoredMeta & { key: string }>>;
  /** The data of the entries of the keys given, of those the store has. */
  getMany(keys: string[]): Promise<StoredEntry[]>;
  write(changes: { entries: StoredEntry[]; index: Array<StoredMeta & { key: string }>; deletes: string[] }): Promise<void>;
  clear(): Promise<void>;
}

declare global {
  interface IITCMap {
    CacheStore: { open(name: string): Promise<CacheStore | undefined> };
  }
}

const DB_PREFIX = 'iitc-cache-';
const DB_VERSION = 2;
// the data of the entries, by key, and their index: time, expiry and size, small enough to load whole
const ENTRIES = 'entries';
const INDEX = 'index';

const promised = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });

/**
 * Opens the store of a cache, by name.
 *
 * @returns The store, or nothing where IndexedDB is missing or fails.
 */
async function open(name: string): Promise<CacheStore | undefined> {
  const idb: IDBFactory | undefined = globalThis.indexedDB;
  if (!idb) return undefined;
  let db: IDBDatabase;
  try {
    const request = idb.open(DB_PREFIX + name, DB_VERSION);
    request.onupgradeneeded = () => {
      // the first version kept data and index together: started anew
      const upgrading = request.result;
      for (const store of [...upgrading.objectStoreNames]) upgrading.deleteObjectStore(store);
      upgrading.createObjectStore(ENTRIES, { keyPath: 'key' });
      upgrading.createObjectStore(INDEX, { keyPath: 'key' });
    };
    db = await promised(request);
  } catch (e) {
    log.warn(`cache store ${name}: cannot open`, e);
    return undefined;
  }
  return {
    loadIndex: () => promised(db.transaction(INDEX, 'readonly').objectStore(INDEX).getAll()),
    getMany: async (keys) => {
      const store = db.transaction(ENTRIES, 'readonly').objectStore(ENTRIES);
      const found = await Promise.all(keys.map((key) => promised<StoredEntry | undefined>(store.get(key))));
      return found.filter((entry): entry is StoredEntry => Boolean(entry));
    },
    write: ({ entries, index, deletes }) => {
      const tx = db.transaction([ENTRIES, INDEX], 'readwrite');
      const data = tx.objectStore(ENTRIES);
      const meta = tx.objectStore(INDEX);
      for (const entry of entries) data.put(entry);
      for (const entry of index) meta.put(entry);
      for (const key of deletes) {
        data.delete(key);
        meta.delete(key);
      }
      return done(tx);
    },
    clear: () => {
      const tx = db.transaction([ENTRIES, INDEX], 'readwrite');
      tx.objectStore(ENTRIES).clear();
      tx.objectStore(INDEX).clear();
      return done(tx);
    },
  };
}

/**
 * @memberof IITC.map
 * @namespace CacheStore
 */
IITC.map.CacheStore = { open };
