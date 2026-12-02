/**
 * Namespace providing portal detail retrieval with caching and request de-duplication.
 *
 * @memberof IITC.portal
 * @namespace details
 */

import type { PortalDetails } from './entity_decode';
import type { PortalData } from './portal';
import type { GameEntity } from './map_renderer';
import type { PortalMarker } from './portal_marker';

/**
 * A native promise with the jQuery-Deferred-style `.done`, `.fail` and `.always` plugins chain, each giving the
 * promise back.
 */
export interface DetailsPromise<T> extends Promise<T> {
  done(...callbacks: Array<(value: T) => unknown>): DetailsPromise<T>;
  fail(...callbacks: Array<(reason?: unknown) => unknown>): DetailsPromise<T>;
  always(...callbacks: Array<(valueOrReason?: unknown) => unknown>): DetailsPromise<T>;
}

/** The data of the portalDetailLoaded hook: guid and success, and on success the details as rendered. */
export interface PortalDetailLoadedData {
  guid: string;
  success: boolean;
  details?: PortalData;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the entity array, straight from the server
  ent?: any[];
  portal?: PortalMarker;
}

/** A getPortalDetails answer. */
interface DetailsResponse {
  error?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the portal array, straight from the server
  result?: any[];
}

interface Deferred {
  resolve(value: PortalData): void;
  reject(reason?: unknown): void;
}

/** The part of the commDataAvailable data read here: the messages, `[guid, time, {plext}]`. */
interface CommData {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- messages straight from the server
  result?: any[];
}

type Cache = InstanceType<IITCMap['Cache']>;

/**
 * Details in the cache: full portal data, as the portal markers store it. Details just fetched are stored as
 * decoded, before the marker made from them stores them again with their guid.
 */
export type CachedDetails = PortalDetails & PortalData;

declare global {
  interface IITCPortalDetails {
    setup(): void;
    get(guid: string): CachedDetails | undefined;
    store(guid: string, dict: PortalDetails | PortalData): void;
    isFresh(guid: string): boolean | undefined;
    remove(guid: string): void;
    dropIfOlder(guid: string, timestamp: number): CachedDetails | undefined;
    invalidate(guid: string): void;
    clear(): void;
    request(guid: string, prefetch?: boolean): DetailsPromise<PortalData>;
    _applyFreshAge(minutes: number): void;
    _applyCommWatch(enabled: boolean): void;
  }

  interface IITCPortal {
    details: IITCPortalDetails;
  }

  interface Window {
    /** legacy name of IITC.portal.details */
    portalDetail: IITCPortalDetails;
  }
}

let cache: Cache;
let reloadInterval: ReturnType<typeof setInterval> | undefined;
const requestQueue: Record<string, DetailsPromise<PortalData> | undefined> = {};

// seconds an entry stays in the cache past its fresh age, so it can still be shown while it reloads
const STALE_GRACE = 2 * 60;

// interval, in seconds, between the cache expiry runs, which also reload the selected portal once it is stale
const EXPIRE_INTERVAL = 20;

// background COMM interest is registered under this name (see IITC.chat.backgroundChannelData)
const COMM_INSTANCE = 'core.portalDetails';

/**
 * Applies the fresh age chosen in the options. Entries already cached keep the expiry they were stored with.
 *
 * @memberof IITC.portal.details
 * @private
 * @param {number} minutes - How long fetched details count as fresh.
 */
const applyFreshAge = function (minutes: number) {
  const seconds = Math.max(1, minutes) * 60;
  cache.REQUEST_CACHE_FRESH_AGE = seconds;
  cache.REQUEST_CACHE_MAX_AGE = seconds + STALE_GRACE;
};

/**
 * Turns the background COMM polling that keeps the cache in step on or off.
 *
 * @memberof IITC.portal.details
 * @private
 * @param {boolean} enabled
 */
const applyCommWatch = function (enabled: boolean) {
  IITC.chat.backgroundChannelData(COMM_INSTANCE, 'all', !!enabled);
};

/**
 * Reloads the details of the selected portal when they are missing or stale, so the sidebar and the status bar
 * follow the cache: cached details are used until they expire or something changes the portal, then reloaded.
 *
 * @memberof IITC.portal.details
 * @private
 */
const reloadSelectedIfStale = function () {
  const guid = window.selectedPortal;
  if (!guid || !window.portals[guid] || requestQueue[guid]) return;
  if (!IITC.portal.details.isFresh(guid)) IITC.portal.details.request(guid);
};

/**
 * Compares the fresh cached details of a portal with a newer sign of it, such as map data or a COMM message:
 * details older than `timestamp` are dropped. Stale details are left to expire.
 *
 * @memberof IITC.portal.details
 * @param {string} guid - The Global Unique Identifier of the portal.
 * @param {number} timestamp - When the portal was last known to change, in ms.
 * @returns {Object|undefined} The fresh cached details that are still current, if any.
 */
const dropIfOlder = function (guid: string, timestamp: number) {
  const details = IITC.portal.details;
  if (!details.isFresh(guid)) return undefined;
  const cached = details.get(guid)!;
  if (timestamp > cached.timestamp) {
    details.remove(guid);
    return undefined;
  }
  return cached;
};

/**
 * Drops the cached details of a portal because they are known to be out of date, and reloads them
 * if the portal is selected. Plugins see the same as when newer map data drops them: `get` returns
 * nothing until the reload fires `portalDetailLoaded`.
 *
 * @memberof IITC.portal.details
 * @param {string} guid - The Global Unique Identifier of the portal.
 */
const invalidate = function (guid: string) {
  IITC.portal.details.remove(guid);
  if (guid === window.selectedPortal) reloadSelectedIfStale();
};

/**
 * Empties the portal details cache, and reloads the details of the selected portal.
 *
 * @memberof IITC.portal.details
 */
const clear = function () {
  for (const guid of cache.keys()) cache.remove(guid);
  reloadSelectedIfStale();
};

/**
 * Drops cached details that COMM shows to be out of date: a game message (not chat) that names a portal
 * at a time after the cached details were last changed. COMM cannot tell what changed (damage, recharge and
 * mods are not even reported), so the details are reloaded rather than patched.
 *
 * @memberof IITC.portal.details
 * @private
 * @param {Object} data - The data of the commDataAvailable hook.
 */
const onCommData = function (data: CommData) {
  if (!data.result || !data.result.length) return;

  // positions of the portals with cached details; COMM names portals by position, not by guid
  let cachedByPosition: Map<string, string> | undefined;
  const findCached = (latE6: number, lngE6: number) => {
    if (!cachedByPosition) {
      cachedByPosition = new Map();
      for (const guid of cache.keys()) {
        const portalData = window.portals[guid]?.options.data;
        if (portalData) cachedByPosition.set(`${portalData.latE6},${portalData.lngE6}`, guid);
      }
    }
    return cachedByPosition.get(`${latE6},${lngE6}`);
  };

  // the latest game message for each cached portal
  const latest = new Map<string, number>();
  for (const msg of data.result) {
    const plext = msg[2]?.plext;
    if (!plext || plext.plextType === 'PLAYER_GENERATED') continue;
    const time = msg[1];

    for (const ent of plext.markup) {
      if (ent[0] !== 'PORTAL') continue;
      const guid = findCached(ent[1].latE6, ent[1].lngE6);
      if (guid && !(latest.get(guid)! >= time)) latest.set(guid, time);
    }
  }

  latest.forEach((time, guid) => {
    const wasFresh = IITC.portal.details.isFresh(guid);
    if (wasFresh && !dropIfOlder(guid, time) && guid === window.selectedPortal) reloadSelectedIfStale();
  });
};

/**
 * Sets up the portal detail handler: the cache with the fresh age from the options, its expiry run,
 * and the COMM watch that drops details as soon as COMM reports a change.
 *
 * @memberof IITC.portal.details
 */
const setup = function () {
  cache = new IITC.map.Cache();
  applyFreshAge(IITC.options.get('iitc.portalDetailsFreshAge'));

  cache.startExpireInterval(EXPIRE_INTERVAL);
  if (reloadInterval) clearInterval(reloadInterval);
  // like the map refresh, the periodic reload waits while the user is idle
  reloadInterval = setInterval(() => {
    if (!window.isIdle?.()) reloadSelectedIfStale();
  }, EXPIRE_INTERVAL * 1000);

  window.removeHook('commDataAvailable', onCommData);
  window.addHook('commDataAvailable', onCommData);
  applyCommWatch(IITC.options.get('iitc.portalDetailsCommWatch'));
};

/**
 * Retrieves portal details from cache by GUID.
 *
 * @memberof IITC.portal.details
 * @param {string} guid - The Global Unique Identifier of the portal.
 * @returns Cached portal details if available.
 */
const get = function (guid: string) {
  return cache.get(guid);
};

/**
 * Stores portal details in the cache.
 *
 * @memberof IITC.portal.details
 * @param {string} guid - The Global Unique Identifier of the portal.
 * @param {object} dict - The portal detail data.
 * @returns Result of cache storage operation.
 */
const store = function (guid: string, dict: PortalDetails | PortalData) {
  return cache.store(guid, dict);
};

/**
 * Checks if portal details are fresh in the cache.
 *
 * @memberof IITC.portal.details
 * @param {string} guid - The Global Unique Identifier of the portal.
 * @returns {boolean} True if details are fresh, false otherwise.
 */
const isFresh = function (guid: string) {
  return cache.isFresh(guid);
};

const remove = function (guid: string) {
  return cache.remove(guid);
};

const handleResponseSuccess = function (deferred: Deferred, guid: string, data: DetailsResponse | null | undefined, prefetch?: boolean) {
  if (!data || data.error || !data.result) {
    handleResponseFailure(deferred, guid, data);
    return;
  }

  // Parse portal details
  const dict: PortalDetails = window.decodeArray.portal(data.result, 'detailed');
  cache.store(guid, dict);

  // entity format, as used in map data
  const ent: GameEntity = [guid, data.result[13], data.result];
  const portal: PortalMarker = IITC.map.request.renderer.createPortalEntity(ent, 'detailed');

  deferred.resolve(portal.options.data);
  window.runHooks('portalDetailLoaded', { guid: guid, success: true, details: portal.options.data, ent: ent, portal: portal });

  // prefetch portal image
  if (prefetch && portal.options.data.image) {
    new Image().src = portal.options.data.image;
  }
};

const handleResponseFailure = function (deferred: Deferred, guid: string, data?: DetailsResponse | null) {
  if (data && data.error === 'RETRY') {
    // server asked us to try again
    doRequest(deferred, guid);
  } else {
    deferred.reject();
    window.runHooks('portalDetailLoaded', { guid: guid, success: false });
  }
};

const doRequest = function (deferred: Deferred, guid: string, prefetch?: boolean) {
  window.postAjax(
    'getPortalDetails',
    { guid: guid },
    function (data: DetailsResponse | null) {
      handleResponseSuccess(deferred, guid, data, prefetch);
    },
    function () {
      handleResponseFailure(deferred, guid);
    }
  );
};

/**
 * Decorates a native promise with jQuery-Deferred-style `.done`/`.fail`/`.always` methods,
 * so plugins can keep chaining `request(guid).done(...)` while core code uses `await`/`.then`
 *
 * Only these three consumption methods are provided (not `.state`/`.progress`/`.pipe`/`.promise`);
 * each forwards the resolved value or rejection reason to its callbacks and returns the same promise,
 * so calls can be chained as in jQuery
 *
 * @param {Promise} promise - Native promise to decorate
 * @returns {Promise} The same promise instance, with `.done`, `.fail` and `.always` attached
 */
const withJQueryCallbacks = function <T>(promise: DetailsPromise<T>) {
  promise.done = function (...callbacks) {
    // keep the empty rejection handler: .done reacts only to fulfilment (as in jQuery)
    // and must not turn a rejected request into an unhandled rejection
    callbacks.forEach((cb) => promise.then(cb, () => {}));
    return promise;
  };
  promise.fail = function (...callbacks) {
    callbacks.forEach((cb) => promise.then(undefined, cb));
    return promise;
  };
  promise.always = function (...callbacks) {
    callbacks.forEach((cb) => promise.then(cb, cb));
    return promise;
  };
  return promise;
};

/**
 * Requests detailed information for a specific portal. If the information is not already being requested,
 * it initiates a new request. Returns a promise that resolves with the portal details.
 *
 * The returned promise is native, additionally exposing jQuery-Deferred-style `.done`/`.fail`/`.always`
 * methods for backward compatibility
 *
 * @memberof IITC.portal.details
 * @param {string} guid - The Global Unique Identifier of the portal.
 * @returns {Promise} A promise that resolves with the portal details upon successful retrieval or rejection on failure.
 */
const request = function (guid: string, prefetch = false) {
  if (!requestQueue[guid]) {
    let resolve!: Deferred['resolve'];
    let reject!: Deferred['reject'];
    const promise = withJQueryCallbacks(
      new Promise<PortalData>((res, rej) => {
        resolve = res;
        reject = rej;
      }) as DetailsPromise<PortalData>
    );
    // drop from the queue once settled so later calls trigger a fresh request
    promise.always(function () {
      delete requestQueue[guid];
    });
    requestQueue[guid] = promise;

    doRequest({ resolve, reject }, guid, prefetch);
  }

  return requestQueue[guid]!;
};

IITC.portal.details = {
  setup,
  get,
  store,
  isFresh,
  remove,
  dropIfOlder,
  invalidate,
  clear,
  request,
  _applyFreshAge: (minutes: number) => cache && applyFreshAge(minutes),
  _applyCommWatch: applyCommWatch,
};

IITC.registerLegacyAliases(IITC.portal, { portalDetail: 'details' });
