/* global IITC, log -- eslint */

/**
 * @file A store in IndexedDB for an IITC.map.Cache, so that map data tiles outlive a restart
 * (see IITC.map.Cache#attachStore).
 */

const DB_PREFIX = 'iitc-cache-';
const DB_VERSION = 2;
// the data of the entries, by key, and their index: time, expiry and size, small enough to load whole
const ENTRIES = 'entries';
const INDEX = 'index';

const promised = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });

/**
 * @memberof IITC.map
 * @namespace CacheStore
 */
IITC.map.CacheStore = {
  /**
   * Opens the store of a cache, by name
   *
   * @param {string} name
   * @returns {Promise<Object|undefined>} The store, or nothing where IndexedDB is missing or fails.
   */
  open: async function (name) {
    const idb = globalThis.indexedDB;
    if (!idb) return undefined;
    let db;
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
        const found = await Promise.all(keys.map((key) => promised(store.get(key))));
        return found.filter(Boolean);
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
  },
};
