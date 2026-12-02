import type { CacheStore, StoredEntry, StoredMeta } from './map_cache_store';

interface Entry {
  time: number;
  expire: number;
  dataStr: string;
}

/** A change waiting for the store: an entry to put, its index alone, or a deletion. */
type Change = StoredEntry | 'index' | null;

/**
 * Manages a cache for map data tiles. The cache has a maximum age and size limit,
 * and these limits can vary for mobile and desktop environments.
 *
 * @memberof IITC.map
 * @class Cache
 */
class Cache {
  /** If younger than this, in seconds, the data in the cache is used rather than fetched from the server. */
  REQUEST_CACHE_FRESH_AGE = 3 * 60;
  /** Maximum age, in seconds: entries are deleted from the cache after this time. */
  REQUEST_CACHE_MAX_AGE = 5 * 60;
  /** If more than this many entries, expire early. */
  REQUEST_CACHE_MAX_ITEMS: number;
  /** Or more than this many characters in all. */
  REQUEST_CACHE_MAX_CHARS: number;

  /** Seconds between a change of the cache and its write to the attached store. */
  declare STORE_DELAY: number;
  /** What the attached store keeps at most: entries this old, in seconds… */
  declare STORE_MAX_AGE: number;
  /** …and this many characters in all. */
  declare STORE_MAX_CHARS: number;

  _cache: Record<string, Entry> = {};
  _cacheCharSize = 0;
  _interval: ReturnType<typeof setInterval> | undefined = undefined;

  // a store that keeps entries across restarts, if one is attached: more than the cache holds in memory.
  // `_stored` mirrors its index, by key; changes reach it in batches
  _store: CacheStore | undefined = undefined;
  _stored = new Map<string, StoredMeta>();
  _dirty = new Map<string, Change>();
  _flushTimer: ReturnType<typeof setTimeout> | undefined = undefined;

  constructor() {
    // NOTE: characters are 16 bits (ECMAScript standard), so divide byte size by two for correct limit
    if (L.Browser.mobile) {
      // on mobile devices, smaller cache size
      this.REQUEST_CACHE_MAX_ITEMS = 300;
      this.REQUEST_CACHE_MAX_CHARS = 5000000 / 2;
    } else {
      // but on desktop, allow more
      this.REQUEST_CACHE_MAX_ITEMS = 1000;
      this.REQUEST_CACHE_MAX_CHARS = 20000000 / 2;
    }
  }

  /**
   * Keeps the entries in a store across restarts, and beyond the size of the cache in memory: entries the cache
   * drops for its limits stay in the store, and come back with `loadFromStore`. The store drops entries past
   * STORE_MAX_AGE, and the oldest beyond STORE_MAX_CHARS.
   *
   * @returns The number of entries in the store.
   */
  async attachStore(store: CacheStore): Promise<number> {
    this._store = store;
    for (const { key, time, expire, size } of await store.loadIndex()) {
      if (!this._stored.has(key)) this._stored.set(key, { time, expire, size });
    }
    this.pruneStore();
    return this._stored.size;
  }

  /**
   * Brings the entries of the given keys that are not in memory back from the store, with their freshness.
   *
   * @returns The number of entries loaded.
   */
  async loadFromStore(keys: string[]): Promise<number> {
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
  }

  /** Drops from the store the entries past STORE_MAX_AGE, then the oldest beyond STORE_MAX_CHARS. */
  pruneStore(): void {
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
  }

  /** Empties the cache, and the attached store. */
  clear(): Promise<void> {
    this._cache = {};
    this._cacheCharSize = 0;
    this._stored.clear();
    this._dirty.clear();
    return this._store ? this._store.clear() : Promise.resolve();
  }

  // records a change for the store
  _changed(qk: string, change: Change): void {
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
  }

  // the entry of the cache, as the store keeps it, and records it in the index of the store
  _toStore(qk: string): StoredEntry {
    const entry = this._cache[qk];
    this._stored.set(qk, { time: entry.time, expire: entry.expire, size: entry.dataStr.length });
    return { key: qk, dataStr: entry.dataStr };
  }

  /** Writes the changes waiting for the attached store. */
  flush(): Promise<void> {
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
  }

  /**
   * Stores data in the cache, in place of an entry of the same key, with its time and expiry.
   *
   * @param qk - The key under which to store the data.
   * @param data - The data to be stored in the cache.
   */
  store(qk: string, data: unknown): void {
    this.remove(qk);

    const time = Date.now();
    const expire = time + this.REQUEST_CACHE_FRESH_AGE * 1000;
    const dataStr = JSON.stringify(data);

    this._cacheCharSize += dataStr.length;
    this._cache[qk] = { time, expire, dataStr };
    if (this._store) this._changed(qk, this._toStore(qk));
  }

  /** Removes an entry from the cache, and from the store. */
  remove(qk: string): void {
    if (qk in this._cache) {
      this._cacheCharSize -= this._cache[qk].dataStr.length;
      delete this._cache[qk];
    }
    // removed on purpose: from the store too
    if (this._stored.delete(qk)) this._changed(qk, null);
  }

  /** The data of a key, if the cache has it in memory. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get(qk: string): any {
    if (qk in this._cache) return JSON.parse(this._cache[qk].dataStr);
    return undefined;
  }

  /**
   * Lists the keys of the entries in the cache, fresh or not.
   *
   * @param stored - Also those only in the attached store.
   */
  keys(stored = false): string[] {
    const keys = Object.keys(this._cache);
    if (stored) for (const key of this._stored.keys()) if (!(key in this._cache)) keys.push(key);
    return keys;
  }

  /**
   * Marks an entry as no longer fresh, keeping its data until it is replaced or expires.
   *
   * @returns Whether the entry was fresh.
   */
  markStale(qk: string): boolean {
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
  }

  /** The time the data of a key was stored, or 0 if there is none. */
  getTime(qk: string): number {
    if (qk in this._cache) return this._cache[qk].time;
    return this._stored.get(qk)?.time || 0;
  }

  /** Whether the data of a key is fresh; undefined if the cache has none in memory. */
  isFresh(qk: string): boolean | undefined {
    if (qk in this._cache) return this._cache[qk].expire >= Date.now();
    return undefined;
  }

  /** Starts expiring entries every `period` seconds. */
  startExpireInterval(period: number): void {
    if (this._interval === undefined) {
      this._interval = setInterval(() => this.runExpire(), period * 1000);
    }
  }

  /** Stops expiring entries periodically. */
  stopExpireInterval(): void {
    if (this._interval !== undefined) {
      clearInterval(this._interval);
      this._interval = undefined;
    }
  }

  /** Drops from memory the entries past their maximum age, and the oldest beyond the item and size limits. */
  runExpire(): void {
    const t = Date.now() - this.REQUEST_CACHE_MAX_AGE * 1000;
    let cacheSize = Object.keys(this._cache).length;
    for (const qk in this._cache) {
      if (cacheSize > this.REQUEST_CACHE_MAX_ITEMS || this._cacheCharSize > this.REQUEST_CACHE_MAX_CHARS || this._cache[qk].time < t) {
        this._cacheCharSize -= this._cache[qk].dataStr.length;
        delete this._cache[qk];
        cacheSize--;
      }
    }
  }
}

// on the prototype, as before, so that a plugin can change them for every cache
Cache.prototype.STORE_DELAY = 2;
Cache.prototype.STORE_MAX_AGE = 7 * 24 * 60 * 60;
Cache.prototype.STORE_MAX_CHARS = 150e6;

IITC.map.Cache = Cache;

IITC.registerLegacyAliases(IITC.map, {
  DataCache: 'Cache',
});
