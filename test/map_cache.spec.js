import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

before(async () => {
  await import('../core/code/map.js');
  await import('../core/code/map_cache.js');
});

describe('IITC.map.Cache', () => {
  let cache;

  beforeEach(() => {
    cache = new IITC.map.Cache();
  });

  it('store/get round-trips a deep copy of the data', () => {
    cache.store('qk', { a: 1, nested: { b: 2 } });
    const got = cache.get('qk');
    expect(got).to.deep.equal({ a: 1, nested: { b: 2 } });
    // get returns a fresh parse, not the same reference
    expect(got).to.not.equal(cache.get('qk'));
  });

  it('get returns undefined for unknown keys', () => {
    expect(cache.get('missing')).to.be.undefined;
  });

  it('isFresh is undefined when absent, true when fresh, false when expired', () => {
    expect(cache.isFresh('qk')).to.be.undefined;

    cache.store('qk', { a: 1 });
    expect(cache.isFresh('qk')).to.be.true;

    // force the entry past its freshness window
    cache._cache['qk'].expire = Date.now() - 1000;
    expect(cache.isFresh('qk')).to.be.false;
  });

  it('getTime returns the stored timestamp, 0 when missing', () => {
    expect(cache.getTime('qk')).to.equal(0);
    cache.store('qk', { a: 1 });
    expect(cache.getTime('qk')).to.be.a('number').that.is.greaterThan(0);
  });

  it('keys lists the stored keys', () => {
    expect(cache.keys()).to.be.empty;
    cache.store('a', 1);
    cache.store('b', 2);
    cache.remove('a');
    expect(cache.keys()).to.deep.equal(['b']);
  });

  it('remove deletes an entry', () => {
    cache.store('qk', { a: 1 });
    cache.remove('qk');
    expect(cache.get('qk')).to.be.undefined;
    expect(cache.isFresh('qk')).to.be.undefined;
  });

  it('runExpire drops entries older than the max age', () => {
    cache.store('old', { a: 1 });
    cache._cache['old'].time = Date.now() - (cache.REQUEST_CACHE_MAX_AGE * 1000 + 1000);
    cache.store('new', { b: 2 });

    cache.runExpire();

    expect(cache.get('old')).to.be.undefined;
    expect(cache.get('new')).to.deep.equal({ b: 2 });
  });

  it('startExpireInterval fires runExpire on the given period; stop halts it', () => {
    const clock = sinon.useFakeTimers();
    try {
      const c = new IITC.map.Cache();
      const spy = sinon.spy(c, 'runExpire');

      c.startExpireInterval(1); // seconds
      clock.tick(1000);
      expect(spy.calledOnce).to.be.true;

      c.startExpireInterval(1); // idempotent: does not add a second interval
      c.stopExpireInterval();
      clock.tick(5000);
      expect(spy.calledOnce).to.be.true;
    } finally {
      clock.restore();
    }
  });
});

describe('IITC.map.Cache with a store', () => {
  let cache;
  let store;
  let clock;

  // a store in memory, as IITC.map.CacheStore opens one in IndexedDB: data and index apart
  const memoryStore = (entries = []) => {
    const data = new Map(entries.map(({ key, dataStr }) => [key, { key, dataStr }]));
    const index = new Map(entries.map(({ key, time, expire, dataStr }) => [key, { key, time, expire, size: dataStr.length }]));
    return {
      data,
      index,
      writes: 0,
      gets: [],
      loadIndex: async () => [...index.values()],
      async getMany(keys) {
        this.gets.push(...keys);
        return keys.filter((key) => data.has(key)).map((key) => data.get(key));
      },
      async write({ entries: puts, index: metas, deletes }) {
        this.writes++;
        for (const entry of puts) data.set(entry.key, entry);
        for (const meta of metas) index.set(meta.key, meta);
        for (const key of deletes) {
          data.delete(key);
          index.delete(key);
        }
      },
      clear: async () => {
        data.clear();
        index.clear();
      },
    };
  };
  const entry = (key, ageSeconds, expireIn = -1, data = { key }) => ({
    key,
    time: Date.now() - ageSeconds * 1000,
    expire: Date.now() + expireIn * 1000,
    dataStr: JSON.stringify(data),
  });
  const tick = async (seconds) => {
    clock.tick(seconds * 1000);
    await Promise.resolve();
  };

  beforeEach(() => {
    clock = sinon.useFakeTimers({ now: Date.UTC(2026, 0, 1), toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    cache = new IITC.map.Cache();
    cache.REQUEST_CACHE_MAX_AGE = 3600;
    cache.STORE_MAX_AGE = 7200;
  });
  afterEach(() => clock.restore());

  it('loads only the index at first, and entries as they are asked for, with their freshness', async () => {
    store = memoryStore([entry('fresh', 10, 60), entry('stale', 600)]);
    expect(await cache.attachStore(store)).to.equal(2);
    expect(cache.get('fresh')).to.be.undefined;
    expect(cache.keys(true).sort()).to.deep.equal(['fresh', 'stale']);
    expect(await cache.loadFromStore(['fresh', 'stale', 'missing'])).to.equal(2);
    expect(store.gets.sort()).to.deep.equal(['fresh', 'stale']);
    expect(cache.get('fresh')).to.deep.equal({ key: 'fresh' });
    expect(cache.isFresh('fresh')).to.be.true;
    expect(cache.isFresh('stale')).to.be.false;
  });

  it('does not load what memory has, nor entries past the max age of the cache', async () => {
    cache.store('a', { v: 'new' });
    store = memoryStore([entry('a', 10, 60, { v: 'old' }), entry('old', 5000)]);
    await cache.attachStore(store);
    expect(await cache.loadFromStore(['a', 'old'])).to.equal(0);
    expect(cache.get('a')).to.deep.equal({ v: 'new' });
  });

  it('drops from the store entries past its max age, and the oldest beyond its size', async () => {
    cache.STORE_MAX_CHARS = 30;
    store = memoryStore([
      entry('new', 10, 60, 'x'.repeat(10)),
      entry('mid', 20, 60, 'x'.repeat(10)),
      entry('older', 30, 60, 'x'.repeat(10)),
      entry('gone', 8000),
    ]);
    await cache.attachStore(store);
    await cache.flush();
    expect([...store.index.keys()].sort()).to.deep.equal(['mid', 'new']);
    expect([...store.data.keys()].sort()).to.deep.equal(['mid', 'new']);
  });

  it('writes stores and removals to the store, batched, and keeps there what memory lets go', async () => {
    store = memoryStore();
    await cache.attachStore(store);
    cache.store('a', { v: 1 });
    cache.store('b', { v: 2 });
    cache.remove('b');
    expect(store.data.size).to.equal(0);
    await tick(cache.STORE_DELAY);
    expect(store.writes).to.equal(1);
    expect([...store.data.keys()]).to.deep.equal(['a']);
    expect(store.index.get('a')).to.include({ size: JSON.stringify({ v: 1 }).length });

    // the memory limits let it go: the store keeps it, to load again
    cache.REQUEST_CACHE_MAX_ITEMS = 0;
    cache.runExpire();
    await cache.flush();
    expect(cache.get('a')).to.be.undefined;
    expect(store.data.has('a')).to.be.true;
    cache.REQUEST_CACHE_MAX_ITEMS = 10;
    expect(await cache.loadFromStore(['a'])).to.equal(1);
    expect(cache.get('a')).to.deep.equal({ v: 1 });
  });

  it('marks stale an entry only in the store, by its index', async () => {
    store = memoryStore([entry('a', 10, 60)]);
    await cache.attachStore(store);
    expect(cache.getTime('a')).to.equal(Date.now() - 10 * 1000);
    expect(cache.markStale('a')).to.be.true;
    expect(cache.markStale('a')).to.be.false;
    await cache.flush();
    expect(store.index.get('a').expire).to.equal(0);
    await cache.loadFromStore(['a']);
    expect(cache.isFresh('a')).to.be.false;
  });

  it('empties the store with the cache', async () => {
    store = memoryStore([entry('a', 10, 60)]);
    await cache.attachStore(store);
    await cache.loadFromStore(['a']);
    await cache.clear();
    expect(cache.get('a')).to.be.undefined;
    expect(cache.keys(true)).to.deep.equal([]);
    expect(store.data.size).to.equal(0);
  });
});

describe('IITC.map.Cache markStale', () => {
  it('makes a fresh entry stale, keeping its data', () => {
    const cache = new IITC.map.Cache();
    cache.store('a', { v: 1 });
    expect(cache.markStale('a')).to.be.true;
    expect(cache.isFresh('a')).to.be.false;
    expect(cache.get('a')).to.deep.equal({ v: 1 });
    expect(cache.markStale('a')).to.be.false;
    expect(cache.markStale('missing')).to.be.false;
  });
});

describe('IITC.map.Cache legacy alias', () => {
  it('keeps window.DataCache pointing at the class', () => {
    expect(window.DataCache).to.equal(IITC.map.Cache);
  });
});
