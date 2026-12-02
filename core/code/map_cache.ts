import type { CacheStore, StoredEntry, StoredMeta } from './map_cache_store';

interface Entry {
  time: number;
  expire: number;
  dataStr: string;
}

/** A change waiting for the store: an entry to put, its index alone (`'index'`), or a deletion (null). */
type Change = StoredEntry | 'index' | null;

// plugins see a plain constructor function, with its methods on the prototype, as before
interface Cache {
  REQUEST_CACHE_FRESH_AGE: number;
  REQUEST_CACHE_MAX_AGE: number;
  REQUEST_CACHE_MAX_ITEMS: number;
  REQUEST_CACHE_MAX_CHARS: number;
  STORE_DELAY: number;
  STORE_MAX_AGE: number;
  STORE_MAX_CHARS: number;
  _cache: Record<string, Entry>;
  _cacheCharSize: number;
  _interval: ReturnType<typeof setInterval> | undefined;
  _store: CacheStore | undefined;
  _stored: Map<string, StoredMeta>;
  _dirty: Map<string, Change>;
  _flushTimer: ReturnType<typeof setTimeout> | undefined;
  attachStore(store: CacheStore): Promise<number>;
  loadFromStore(keys: string[]): Promise<number>;
  pruneStore(): void;
  clear(): Promise<void>;
  _changed(qk: string, change: Change): void;
  _toStore(qk: string): StoredEntry;
  flush(): Promise<void>;
  store(qk: string, data: unknown): void;
  remove(qk: string): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the data stored, as parsed
  get(qk: string): any;
  keys(stored?: boolean): string[];
  markStale(qk: string): boolean;
  getTime(qk: string): number;
  isFresh(qk: string): boolean | undefined;
  startExpireInterval(period: number): void;
  stopExpireInterval(): void;
  runExpire(): void;
}

interface CacheConstructor {
  new (): Cache;
  prototype: Cache;
}

declare global {
  interface IITCMap {
    Cache: CacheConstructor;
  }
}

/**
 * Manages a cache for map data tiles. The cache has a maximum age and size limit,
 * and these limits can vary for mobile and desktop environments.
 *
 * @memberof IITC.map
 * @class Cache
 */
const Cache = function (this: Cache) {
  this.REQUEST_CACHE_FRESH_AGE = 3 * 60; // if younger than this, use data in the cache rather than fetching from the server

  this.REQUEST_CACHE_MAX_AGE = 5 * 60; // maximum cache age. entries are deleted from the cache after this time

  // NOTE: characters are 16 bits (ECMAScript standard), so divide byte size by two for correct limit
  if (L.Browser.mobile) {
    // on mobile devices, smaller cache size
    this.REQUEST_CACHE_MAX_ITEMS = 300; // if more than this many entries, expire early
    this.REQUEST_CACHE_MAX_CHARS = 5000000 / 2; // or more than this total size
  } else {
    // but on desktop, allow more
    this.REQUEST_CACHE_MAX_ITEMS = 1000; // if more than this many entries, expire early
    this.REQUEST_CACHE_MAX_CHARS = 20000000 / 2; // or more than this total size
  }

  this._cache = {};
  this._cacheCharSize = 0;

  this._interval = undefined;

  // a store that keeps entries across restarts, if one is attached: more than the cache holds in memory.
  // `_stored` mirrors its index, by key: {time, expire, size}; changes reach it in batches
  this._store = undefined;
  this._stored = new Map();
  this._dirty = new Map();
  this._flushTimer = undefined;
} as unknown as CacheConstructor;
IITC.map.Cache = Cache;

// seconds between a change of the cache and its write to the attached store
Cache.prototype.STORE_DELAY = 2;
// what the attached store keeps at most: entries this old, in seconds, and this many characters in all
Cache.prototype.STORE_MAX_AGE = 7 * 24 * 60 * 60;
Cache.prototype.STORE_MAX_CHARS = 150e6;

/**
 * Keeps the entries in a store across restarts, and beyond the size of the cache in memory: entries the cache
 * drops for its limits stay in the store, and come back with `loadFromStore`. The store drops entries past
 * STORE_MAX_AGE, and the oldest beyond STORE_MAX_CHARS.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {Object} store - with `loadIndex()` giving `{key, time, expire, size}` of every entry, `getMany(keys)`
 *   giving `{key, dataStr}` of those it has, `write({entries, index, deletes})` and `clear()`, all promises
 * @returns {Promise<number>} The number of entries in the store.
 */
Cache.prototype.attachStore = async function (store: CacheStore) {
  this._store = store;
  for (const { key, time, expire, size } of await store.loadIndex()) {
    if (!this._stored.has(key)) this._stored.set(key, { time, expire, size });
  }
  this.pruneStore();
  return this._stored.size;
};

/**
 * Brings the entries of the given keys that are not in memory back from the store, with their freshness
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {string[]} keys
 * @returns {Promise<number>} The number of entries loaded.
 */
Cache.prototype.loadFromStore = async function (keys: string[]) {
  if (!this._store) return 0;
  const oldest = Date.now() - this.REQUEST_CACHE_MAX_AGE * 1000;
  const wanted = keys.filter((key) => !(key in this._cache) && (this._stored.get(key)?.time ?? -Infinity) >= oldest);
  if (!wanted.length) return 0;
  let loaded = 0;
  for (const { key, dataStr } of await this._store.getMany(wanted)) {
    const meta = this._stored.get(key);
    // stored again, or dropped, while it loaded
    if (key in this._cache || !meta || typeof dataStr !== 'string') continue;
    this._cache[key] = { time: meta.time, expire: meta.expire, dataStr };
    this._cacheCharSize += dataStr.length;
    loaded++;
  }
  this.runExpire();
  return loaded;
};

/**
 * Drops from the store the entries past STORE_MAX_AGE, then the oldest beyond STORE_MAX_CHARS
 *
 * @function
 * @memberof IITC.map.Cache
 */
Cache.prototype.pruneStore = function () {
  if (!this._store) return;
  const oldest = Date.now() - this.STORE_MAX_AGE * 1000;
  let chars = 0;
  const byAge = [...this._stored].sort(([, a], [, b]) => b.time - a.time);
  for (const [key, meta] of byAge) {
    chars += meta.size;
    if (meta.time < oldest || chars > this.STORE_MAX_CHARS) {
      this._stored.delete(key);
      this._changed(key, null);
    }
  }
};

/**
 * Empties the cache, and the attached store.
 *
 * @function
 * @memberof IITC.map.Cache
 * @returns {Promise}
 */
Cache.prototype.clear = function () {
  this._cache = {};
  this._cacheCharSize = 0;
  this._stored.clear();
  this._dirty.clear();
  return this._store ? this._store.clear() : Promise.resolve();
};

// records a change for the store: an entry to put, its index alone (`index`), or a deletion (null)
Cache.prototype._changed = function (qk: string, change: Change) {
  if (!this._store) return;
  const previous = this._dirty.get(qk);
  // a change of the index alone keeps the data waiting to be written
  this._dirty.set(qk, change === 'index' && previous && previous !== 'index' ? previous : change);
  if (this._flushTimer === undefined) {
    this._flushTimer = setTimeout(() => {
      this._flushTimer = undefined;
      this.flush();
    }, this.STORE_DELAY * 1000);
  }
};

// the entry of the cache, as the store keeps it, and records it in the index of the store
Cache.prototype._toStore = function (qk: string) {
  const entry = this._cache[qk];
  this._stored.set(qk, { time: entry.time, expire: entry.expire, size: entry.dataStr.length });
  return { key: qk, dataStr: entry.dataStr };
};

/**
 * Writes the changes waiting for the attached store.
 *
 * @function
 * @memberof IITC.map.Cache
 * @returns {Promise}
 */
Cache.prototype.flush = function () {
  if (!this._store || !this._dirty.size) return Promise.resolve();
  const entries: StoredEntry[] = [];
  const index: Array<StoredMeta & { key: string }> = [];
  const deletes: string[] = [];
  for (const [key, change] of this._dirty) {
    if (change === null) {
      deletes.push(key);
      continue;
    }
    if (change !== 'index') entries.push(change);
    const meta = this._stored.get(key);
    if (meta) index.push({ key, ...meta });
  }
  this._dirty.clear();
  return this._store.write({ entries, index, deletes }).catch((e) => log.warn('map data store: write failed', e));
};

/**
 * Stores data in the cache.
 * If an entry for the given key already exists, it's removed before the new data is stored.
 * The data is stored along with its timestamp and expiration time.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {string} qk - The key under which to store the data.
 * @param {object} data - The data to be stored in the cache.
 */
Cache.prototype.store = function (qk: string, data: unknown) {
  this.remove(qk);

  const time = Date.now();
  const expire = time + this.REQUEST_CACHE_FRESH_AGE * 1000;

  const dataStr = JSON.stringify(data);

  this._cacheCharSize += dataStr.length;
  this._cache[qk] = { time: time, expire: expire, dataStr: dataStr };
  if (this._store) this._changed(qk, this._toStore(qk));
};

/**
 * Removes a specific entry from the cache based on its key.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {string} qk - The key of the data to remove from the cache.
 */
Cache.prototype.remove = function (qk: string) {
  if (qk in this._cache) {
    this._cacheCharSize -= this._cache[qk].dataStr.length;
    delete this._cache[qk];
  }
  // removed on purpose: from the store too
  if (this._stored.delete(qk)) this._changed(qk, null);
};

/**
 * Retrieves the data for a given key from the cache.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {string} qk - The key of the data to retrieve.
 * @returns {object|undefined} The cached data if it exists, otherwise undefined.
 */
Cache.prototype.get = function (qk: string) {
  if (qk in this._cache) return JSON.parse(this._cache[qk].dataStr);
  else return undefined;
};

/**
 * Lists the keys of the entries in the cache, fresh or not.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {boolean} [stored=false] - Also those only in the attached store.
 * @returns {string[]} The keys.
 */
Cache.prototype.keys = function (stored?: boolean) {
  const keys = Object.keys(this._cache);
  if (stored) for (const key of this._stored.keys()) if (!(key in this._cache)) keys.push(key);
  return keys;
};

/**
 * Marks an entry as no longer fresh, keeping its data until it is replaced or expires.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {string} qk - The key.
 * @returns {boolean} Whether the entry was fresh.
 */
Cache.prototype.markStale = function (qk: string) {
  const now = Date.now();
  const entry = this._cache[qk];
  const meta = this._stored.get(qk);
  const wasFresh = (entry && entry.expire >= now) || (!entry && meta && meta.expire >= now);
  if (entry) entry.expire = 0;
  if (meta && meta.expire !== 0) {
    meta.expire = 0;
    this._changed(qk, 'index');
  }
  return Boolean(wasFresh);
};

/**
 * Retrieves the timestamp for the given key from the cache.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {string} qk - The key of the data to check.
 * @returns {number} The timestamp of the data if it exists, otherwise 0.
 */
Cache.prototype.getTime = function (qk: string) {
  if (qk in this._cache) return this._cache[qk].time;
  return this._stored.get(qk)?.time || 0;
};

/**
 * Checks if the data for the given key is fresh.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {string} qk - The key of the data to check.
 * @returns {boolean|undefined} True if the data is fresh, false if it's stale, undefined if data doesn't exist.
 */
Cache.prototype.isFresh = function (qk: string) {
  if (qk in this._cache) {
    const t = Date.now();
    if (this._cache[qk].expire >= t) return true;
    else return false;
  }

  return undefined;
};

/**
 * Starts the interval to periodically run the cache expiration.
 *
 * @function
 * @memberof IITC.map.Cache
 * @param {number} period - The period in seconds between each expiration run.
 */
Cache.prototype.startExpireInterval = function (period: number) {
  if (this._interval === undefined) {
    this._interval = setInterval(() => {
      this.runExpire();
    }, period * 1000);
  }
};

/**
 * Stops the interval that checks for cache expiration.
 * This function clears the interval set for running the cache expiration check,
 * effectively stopping automatic cache cleanup.
 *
 * @function
 * @memberof IITC.map.Cache
 */
Cache.prototype.stopExpireInterval = function () {
  if (this._interval !== undefined) {
    clearInterval(this._interval);
    this._interval = undefined;
  }
};

/**
 * Runs the cache expiration process.
 * This function checks and removes expired cache entries based on the maximum age, item count,
 * and character size limits.
 *
 * @function
 * @memberof IITC.map.Cache
 */
Cache.prototype.runExpire = function () {
  const t = Date.now() - this.REQUEST_CACHE_MAX_AGE * 1000;

  let cacheSize = Object.keys(this._cache).length;

  for (const qk in this._cache) {
    if (cacheSize > this.REQUEST_CACHE_MAX_ITEMS || this._cacheCharSize > this.REQUEST_CACHE_MAX_CHARS || this._cache[qk].time < t) {
      this._cacheCharSize -= this._cache[qk].dataStr.length;
      delete this._cache[qk];
      cacheSize--;
    }
  }
};

IITC.registerLegacyAliases(IITC.map, {
  DataCache: 'Cache',
});
