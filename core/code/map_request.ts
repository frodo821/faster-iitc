import type { GameEntity, Renderer } from './map_renderer';
import type { TileParams } from './map_tiles';

type Cache = InstanceType<IITCMap['Cache']>;
type DebugTiles = InstanceType<IITCMap['DebugTiles']>;
type Timer = ReturnType<typeof setTimeout>;

/** The data of a map data tile, as getEntities answers it and the cache keeps it. */
interface TileData {
  deletedGameEntityGuids?: string[];
  gameEntities?: GameEntity[];
}

/** A tile of the view of a refresh: its id and bounds. */
interface ViewTile {
  tile_id: string;
  latNorth: number;
  latSouth: number;
  lngWest: number;
  lngEast: number;
}

/** A tile waiting to be rendered, with what is left of it. */
interface RenderQueueItem {
  id: string;
  deleted: string[];
  entities: GameEntity[];
  status: string;
}

interface RequestStatus {
  short: string;
  long: string | undefined;
  progress: number | undefined;
}

// plugins see a plain constructor function, with its methods on the prototype, as before
interface Request {
  cache: Cache;
  MAP_DATA_STALE_KEEP: number;
  renderer: Renderer;
  /** alias of `renderer` */
  render: Renderer;
  debugTiles: DebugTiles;

  activeRequestCount: number;
  requestedTiles: Record<string, boolean>;
  renderQueue: RenderQueueItem[];
  renderQueueTimer: Timer | undefined;
  renderQueuePaused: boolean;
  idle: boolean;

  MAX_REQUESTS: number;
  NUM_TILES_PER_REQUEST: number;
  MAX_TILE_RETRIES: number;
  MOVE_REFRESH: number;
  STARTUP_REFRESH: number;
  IDLE_RESUME_REFRESH: number;
  DOWNLOAD_DELAY: number;
  RUN_QUEUE_DELAY: number;
  BAD_REQUEST_RUN_QUEUE_DELAY: number;
  EMPTY_RESPONSE_RUN_QUEUE_DELAY: number;
  TIMEOUT_REQUEST_RUN_QUEUE_DELAY: number;
  RENDER_BATCH_SIZE: number;
  RENDER_SLICE_STEP: number;
  RENDER_SLICE_TIME: number;
  RENDER_PAUSE: number;
  REFRESH_CLOSE: number;
  REFRESH_FAR: number;
  FETCH_TO_REFRESH_FACTOR: number;
  STORE_LOAD_TIMEOUT: number;
  STORE_PRUNE_INTERVAL: number;
  COMM_REFRESH: number;

  status: RequestStatus;
  timer: Timer | undefined;
  timerExpectedTimeoutTime: number;
  fetchedDataParams: { bounds: L.LatLngBounds; mapZoom: number; dataZoom: number } | undefined;
  refreshStartTime: number;
  refreshId: number;
  tileErrorCount: Record<string, number>;
  /** the tiles wanted, in the order they are fetched */
  queuedTiles: Record<string, string>;
  cachedTileCount: number;
  requestedTileCount: number;
  successTileCount: number;
  failedTileCount: number;
  staleTileCount: number;

  applyFreshAge(minutes?: number): void;
  start(): void;
  loadStoredTiles(): Promise<unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the data of the commDataAvailable hook, from the server
  onCommData(data: any): void;
  mapMoveStart(): void;
  mapMoveEnd(): void;
  idleResume(): void;
  clearTimeout(): void;
  refreshOnTimeout(seconds: number): void;
  setStatus(short: string, long?: string, progress?: number): void;
  getStatus(): RequestStatus;
  refresh(): void;
  queueTiles(tiles: ViewTile[], mapZoom: number): void;
  delayProcessRequestQueue(seconds: number): void;
  processRequestQueue(): void;
  sendTileRequest(tiles: string[]): void;
  requeueTile(id: string, error: boolean): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the answer of getEntities, from the server
  handleResponse(data: any, tiles: string[], success: boolean): void;
  resetRenderQueue(): void;
  pushRenderQueue(id: string, data: TileData, status: string): void;
  startQueueTimer(delay?: number): void;
  pauseRenderQueue(pause: boolean): void;
  processRenderQueue(): void;
}

interface RequestConstructor {
  new (): Request;
  prototype: Request;
}

declare global {
  interface IITCMap {
    Request: RequestConstructor;
    /** the map data requester, made by IITC.map.setup */
    request: Request;
  }
  interface Window {
    // legacy alias of IITC.map.Request
    MapDataRequest: RequestConstructor;
  }
}

/**
 * Of each request, the entity guids of its render pass: those the data of each tile gave last, and those of the
 * stale data shown while a tile loaded. From the first tile of a pass to its end; kept apart from the request,
 * whose properties plugins see.
 */
const renderPasses = new WeakMap<Request, { tileGuids: Record<string, string[]>; previewGuids: Record<string, string[]> }>();

/**
 * Class for managing map data requests from the Ingress servers, caching the data, and passing it to the renderer.
 *
 * @memberof IITC.map
 * @class Request
 */
IITC.map.Request = function (this: Request) {
  this.cache = new IITC.map.Cache();
  // portals barely move or change names; links, fields and levels change, and COMM shows when. so tiles are
  // fetched again after the fresh age of the options (or sooner when COMM names one of their portals), and stale
  // tiles are kept for a week, to be shown while they are fetched again
  this.MAP_DATA_STALE_KEEP = 7 * 24 * 60 * 60;
  this.applyFreshAge(IITC.options?.get?.('iitc.mapDataFreshAge'));
  // memory holds the tiles in use, and a few around; the store (see loadStoredTiles) holds many more
  this.cache.REQUEST_CACHE_MAX_ITEMS = L.Browser.mobile ? 600 : 3000;
  this.cache.REQUEST_CACHE_MAX_CHARS = (L.Browser.mobile ? 20e6 : 80e6) / 2;
  this.renderer = new IITC.map.Renderer();
  this.debugTiles = new IITC.map.DebugTiles();

  this.activeRequestCount = 0;
  this.requestedTiles = {};

  this.renderQueue = [];
  this.renderQueueTimer = undefined;
  this.renderQueuePaused = false;

  this.idle = false;

  // no more than this many requests in parallel. stock site seems to rely on browser limits (6, usually), sending
  // many requests at once.
  // using our own queue limit ensures that other requests (e.g. chat, portal details) don't get delayed
  this.MAX_REQUESTS = 5;

  // this many tiles in one request
  this.NUM_TILES_PER_REQUEST = 25;

  // number of times to retry a tile after an error (including "error: TIMEOUT" now - as stock intel does)
  // TODO? different retry counters for TIMEOUT vs other errors..?
  this.MAX_TILE_RETRIES = 5;

  // refresh timers
  this.MOVE_REFRESH = 0.4; // time, after a map move (pan/zoom) before starting the refresh processing
  this.STARTUP_REFRESH = 0.1; // refresh time used on first load of IITC
  this.IDLE_RESUME_REFRESH = 5; // refresh time used after resuming from idle

  // after one of the above, there's an additional delay between preparing the refresh (clearing out of bounds,
  // processing cache, etc) and actually sending the first network requests
  this.DOWNLOAD_DELAY = 1; // delay after preparing the data download before tile requests are sent

  // a short delay between one request finishing and the queue being run for the next request.
  this.RUN_QUEUE_DELAY = 0;

  // delay before processing the queue after failed requests
  this.BAD_REQUEST_RUN_QUEUE_DELAY = 5; // longer delay before doing anything after errors (other than TIMEOUT)

  // delay before processing the queue after empty responses
  this.EMPTY_RESPONSE_RUN_QUEUE_DELAY = 5; // also long delay - empty responses are likely due to some server issues

  // delay before processing the queue after error==TIMEOUT requests. this is 'expected', so minimal extra delay over the regular RUN_QUEUE_DELAY
  this.TIMEOUT_REQUEST_RUN_QUEUE_DELAY = 0;

  // render queue
  // number of items to process in each render pass. there are pros and cons to smaller and larger values
  // (however, if using leaflet canvas rendering, it makes sense to push as much as possible through every time)
  this.RENDER_BATCH_SIZE = window.map.options.preferCanvas ? 1e9 : 1500;

  // with the tiled vector layer, a batch only redraws the tiles it touches, so the queue is processed in short
  // slices that leave the main thread free in between: entities per step, and time per slice in ms, short enough
  // for a 120 Hz frame
  this.RENDER_SLICE_STEP = 50;
  this.RENDER_SLICE_TIME = 6;

  // delay before repeating the render loop. this gives a better chance for user interaction
  this.RENDER_PAUSE = window.isApp ? 0.2 : 0.1; // 200ms mobile, 100ms desktop

  this.REFRESH_CLOSE = 300; // refresh time to use for close views z>12 when not idle and not moving
  this.REFRESH_FAR = 900; // refresh time for far views z <= 12
  this.FETCH_TO_REFRESH_FACTOR = 2; // minimum refresh time is based on the time to complete a data fetch, times this value

  // ensure we have some initial map status
  this.setStatus('startup', undefined, -1);
} as unknown as RequestConstructor;

/**
 * Sets how long fetched map data tiles count as fresh. Tiles already cached keep the expiry they were stored with.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {number} [minutes=15]
 */
IITC.map.Request.prototype.applyFreshAge = function (minutes) {
  // any value that is not a positive number, as an option may hold, gives the default
  const seconds = ((minutes as number) > 0 ? (minutes as number) : 15) * 60;
  this.cache.REQUEST_CACHE_FRESH_AGE = seconds;
  this.cache.REQUEST_CACHE_MAX_AGE = Math.max(seconds, this.MAP_DATA_STALE_KEEP);
};

// backward-compatible alias for the renderer, historically exposed as `.render`
Object.defineProperty(IITC.map.Request.prototype, 'render', {
  get() {
    return this.renderer;
  },
  set(value) {
    this.renderer = value;
  },
  configurable: true,
});

/**
 * Starts the data request process, setting up hooks and callbacks.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.start = function () {
  // setup idle resume function
  window.addResumeFunction(() => {
    this.idleResume();
  });

  // and map move start/end callbacks
  window.map.on('movestart', this.mapMoveStart, this);
  window.map.on('moveend', this.mapMoveEnd, this);

  // then set a timeout to start the first refresh, once the tiles kept from the last run are back
  this.setStatus('refreshing', undefined, -1);
  this.loadStoredTiles().then(() => this.refreshOnTimeout(this.STARTUP_REFRESH));

  this.cache?.startExpireInterval(15);

  window.addHook('commDataAvailable', (data) => this.onCommData(data));
};

// longest wait, in seconds, for the store of tiles before the first refresh
IITC.map.Request.prototype.STORE_LOAD_TIMEOUT = 3;

/**
 * Attaches the store of map data tiles kept across restarts to the cache: its index loads now, the tiles as
 * refreshes need them. Changes are written as they come, and at once when the page is hidden, as a mobile app
 * may be stopped then.
 *
 * @function
 * @memberof IITC.map.Request
 * @returns {Promise} Settles once the tiles are loaded, or after STORE_LOAD_TIMEOUT.
 */
IITC.map.Request.prototype.loadStoredTiles = function () {
  if (!this.cache || !IITC.map.CacheStore) return Promise.resolve();
  const load = IITC.map.CacheStore.open('map-data')
    .then((store) => store && this.cache.attachStore(store))
    .then((count) => {
      if (count === undefined) return;
      log.log(`map data: ${count} tiles in the store`);
      setInterval(() => this.cache.pruneStore(), this.STORE_PRUNE_INTERVAL * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.cache.flush();
      });
    })
    .catch((e) => log.warn('map data: cannot open the store of tiles', e));
  return Promise.race([load, new Promise((resolve) => setTimeout(resolve, this.STORE_LOAD_TIMEOUT * 1000))]);
};

// seconds between the runs that drop old tiles from the store
IITC.map.Request.prototype.STORE_PRUNE_INTERVAL = 10 * 60;

// how soon a refresh comes once COMM shows a change in the data of the view, in seconds
IITC.map.Request.prototype.COMM_REFRESH = 30;

/**
 * Marks stale the cached tiles that COMM shows to be out of date: those holding a portal that a game message
 * (not chat) names, at a time after the tile was fetched, at every data zoom cached. COMM names portals by
 * position, so the tiles are found by position too. A change in the view brings the next refresh closer.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {Object} data - The data of the commDataAvailable hook.
 */
IITC.map.Request.prototype.onCommData = function (data) {
  if (!this.cache || !data.result || !data.result.length) return;

  // the tile parameters of the data zooms in the cache
  let zooms: TileParams[] | undefined;
  const paramsOfCache = () => {
    const seen = new Map<string, TileParams>();
    for (const key of this.cache.keys(true)) {
      const zoom = key.slice(0, key.indexOf('_'));
      if (!seen.has(zoom)) seen.set(zoom, IITC.map.tiles.getMapZoomParameters(Number(zoom)));
    }
    return [...seen.values()];
  };

  // the vertices of the links and fields at each portal position drawn, for messages of their destruction
  let ends: Map<string, [number, number][]> | undefined;
  const endsOfDrawn = () => {
    const found = new Map<string, [number, number][]>();
    const add = (points: { latE6: number; lngE6: number }[]) => {
      for (const p of points) {
        const key = p.latE6 + ',' + p.lngE6;
        let list = found.get(key);
        if (!list) found.set(key, (list = []));
        for (const q of points) if (q !== p) list.push([q.latE6, q.lngE6]);
      }
    };
    for (const guid in window.links) {
      const d = window.links[guid].options.data;
      add([
        { latE6: d.oLatE6, lngE6: d.oLngE6 },
        { latE6: d.dLatE6, lngE6: d.dLngE6 },
      ]);
    }
    for (const guid in window.fields) add(window.fields[guid].options.data.points);
    return found;
  };

  let inView = false;
  const markStale = (latE6: number, lngE6: number, time: number) => {
    const lat = latE6 / 1e6;
    const lng = lngE6 / 1e6;
    zooms ||= paramsOfCache();
    for (const params of zooms) {
      const id = IITC.map.tiles.pointToTileId(params, IITC.map.tiles.lngToTile(lng, params), IITC.map.tiles.latToTile(lat, params));
      if (this.cache.getTime(id) < time && this.cache.markStale(id) && this.fetchedDataParams?.bounds.contains([lat, lng])) inView = true;
    }
  };
  for (const msg of data.result) {
    const plext = msg[2]?.plext;
    if (!plext || plext.plextType === 'PLAYER_GENERATED') continue;
    const time = msg[1];
    // a link or field destroyed is also in the tiles of its other portals, which the message does not name
    const destroyed = plext.markup.some((ent: [string, { plain?: string }]) => ent[0] === 'TEXT' && ent[1].plain?.includes('destroyed'));
    for (const ent of plext.markup) {
      if (ent[0] !== 'PORTAL') continue;
      markStale(ent[1].latE6, ent[1].lngE6, time);
      if (destroyed) {
        ends ||= endsOfDrawn();
        for (const [latE6, lngE6] of ends.get(ent[1].latE6 + ',' + ent[1].lngE6) || []) markStale(latE6, lngE6, time);
      }
    }
  }

  // a refresh waiting on its timer comes sooner; one under way already fetches what it needs
  if (inView && this.timer && this.timerExpectedTimeoutTime - Date.now() > this.COMM_REFRESH * 1000) {
    this.refreshOnTimeout(this.COMM_REFRESH);
  }
};

/**
 * Callback for map movement start. Pauses the rendering and data requests.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.mapMoveStart = function () {
  log.debug('refresh map movestart');

  this.setStatus('paused');
  this.clearTimeout();
  this.pauseRenderQueue(true);
};

/**
 * Handles map movement end. Determines whether new data needs to be fetched based on map bounds and zoom level.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.mapMoveEnd = function () {
  // longitude is compared as fetched, past 180 included; latitude beyond the projection limit is
  // outside every possible fetch, so it must not count against the area we have
  const view = window.map.getBounds();
  const maxLat = (window.map.options.crs as L.CRS & { projection: { MAX_LATITUDE: number } }).projection.MAX_LATITUDE;
  const bounds = new L.LatLngBounds([Math.max(view.getSouth(), -maxLat), view.getWest()], [Math.min(view.getNorth(), maxLat), view.getEast()]);

  if (this.fetchedDataParams) {
    // we have fetched (or are fetching) data...
    if (this.fetchedDataParams.mapZoom === window.map.getZoom() && this.fetchedDataParams.bounds.contains(bounds)) {
      // ... and the zoom level is the same and the current bounds is inside the fetched bounds
      // so, no need to fetch data. if there's time left, restore the original timeout

      const remainingTime = (this.timerExpectedTimeoutTime - Date.now()) / 1000;

      if (remainingTime > this.MOVE_REFRESH) {
        this.setStatus('done', 'Map moved, but no data updates needed');
        this.refreshOnTimeout(remainingTime);
        this.pauseRenderQueue(false);
        return;
      }
    }
  }

  this.setStatus('refreshing', undefined, -1);
  this.refreshOnTimeout(this.MOVE_REFRESH);
};

/**
 * Resumes data fetching and rendering after being idle.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.idleResume = function () {
  // if we have no timer set and there are no active requests, refresh has gone idle and the timer needs restarting

  if (this.idle) {
    log.debug('refresh map idle resume');
    this.idle = false;
    this.setStatus('idle restart', undefined, -1);
    this.refreshOnTimeout(this.IDLE_RESUME_REFRESH);
  }
};

/**
 * Clears the current data refresh timeout.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.clearTimeout = function () {
  if (this.timer) {
    log.debug('cancelling existing map refresh timer');
    clearTimeout(this.timer);
    this.timer = undefined;
  }
};

/**
 * Sets a timeout to refresh the map data.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {number} seconds - Time in seconds to wait before refreshing the map data.
 */
IITC.map.Request.prototype.refreshOnTimeout = function (seconds) {
  this.clearTimeout();

  log.debug(`starting map refresh in ${seconds} seconds`);

  // double setTimeout used to ensure the delay occurs after any browser-related rendering/updating/etc
  this.timer = setTimeout(() => {
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.refresh();
    }, seconds * 1000);
  }, 0);
  this.timerExpectedTimeoutTime = Date.now() + seconds * 1000;
};

/**
 * Sets the current status of the map data request, including a short description, long description, and progress.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {string} short - Short description of the current status.
 * @param {string} [long] - Long description of the current status.
 * @param {number} [progress] - Progress indicator, typically represented as a percentage.
 */
IITC.map.Request.prototype.setStatus = function (short, long, progress) {
  this.status = { short: short, long: long, progress: progress };
  IITC.statusbar.map.update();
};

/**
 * Gets the current status of the map data request, including short description, long description, and progress.
 *
 * @function
 * @memberof IITC.map.Request
 * @returns {Object} An object containing the current status of the map data request.
 */
IITC.map.Request.prototype.getStatus = function () {
  return this.status;
};

/**
 * Initiates the map data refresh process. This includes resetting necessary properties,
 * preparing requests for map data, and handling cached data.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.refresh = function () {
  // if we're idle, don't refresh
  if (window.isIdle()) {
    log.debug('suspending map refresh - is idle');
    this.setStatus('idle');
    this.idle = true;
    return;
  }

  // time the refresh cycle
  this.refreshStartTime = Date.now();

  this.debugTiles.reset();
  this.resetRenderQueue();

  // a 'set' to keep track of hard failures for tiles
  this.tileErrorCount = {};

  // the 'set' of requested tile QKs
  // NOTE: javascript does not guarantee any order to properties of an object. however, in all major implementations
  // properties retain the order they are added in. IITC uses this to control the tile fetch order. if browsers change
  // then fetch order isn't optimal, but it won't break things.
  this.queuedTiles = {};

  const bounds = window.map.getBounds();
  const mapZoom = window.map.getZoom();

  const dataZoom = IITC.map.tiles.getDataZoomForMapZoom(mapZoom);

  const tileParams = IITC.map.tiles.getMapZoomParameters(dataZoom);

  const x1 = IITC.map.tiles.lngToTile(bounds.getWest(), tileParams);
  const x2 = IITC.map.tiles.lngToTile(bounds.getEast(), tileParams);
  // the view can reach past the mercator limit, the tile grid cannot
  const y1 = Math.max(IITC.map.tiles.latToTile(bounds.getNorth(), tileParams), 0);
  const y2 = Math.min(IITC.map.tiles.latToTile(bounds.getSouth(), tileParams), tileParams.tilesPerEdge - 1);

  // calculate the full bounds for the data - including the part of the tiles off the screen edge
  const dataBounds = new L.LatLngBounds([
    [IITC.map.tiles.tileToLat(y2 + 1, tileParams), IITC.map.tiles.tileToLng(x1, tileParams)],
    [IITC.map.tiles.tileToLat(y1, tileParams), IITC.map.tiles.tileToLng(x2 + 1, tileParams)],
  ]);

  // store the parameters used for fetching the data. used to prevent unneeded refreshes after move/zoom
  this.fetchedDataParams = { bounds: dataBounds, mapZoom: mapZoom, dataZoom: dataZoom };

  window.runHooks('mapDataRefreshStart', { bounds: bounds, mapZoom: mapZoom, dataZoom: dataZoom, minPortalLevel: tileParams.level, tileBounds: dataBounds });

  this.renderer.startRenderPass(dataBounds);
  renderPasses.delete(this);

  window.runHooks('mapDataEntityInject', { callback: this.renderer.processGameEntities.bind(this.renderer) });

  log.debug(
    `requesting data tiles at zoom ${dataZoom} (L${tileParams.level}+ portals, ${tileParams.tilesPerEdge} tiles per global edge), map zoom is ${mapZoom}`
  );

  this.cachedTileCount = 0;
  this.requestedTileCount = 0;
  this.successTileCount = 0;
  this.failedTileCount = 0;
  this.staleTileCount = 0;

  // the tiles of the view
  const tiles: ViewTile[] = [];
  // y goes from left to right
  for (let y = y1; y <= y2; y++) {
    // x goes from bottom to top(?)
    // a wrapped tile id serves every world copy on screen, so one pass over a single copy covers them all
    const xLast = Math.min(x2, x1 + tileParams.tilesPerEdge - 1);
    for (let x = x1; x <= xLast; x++) {
      const tile_id = IITC.map.tiles.pointToTileId(tileParams, x, y);
      const latNorth = IITC.map.tiles.tileToLat(y, tileParams);
      const latSouth = IITC.map.tiles.tileToLat(y + 1, tileParams);
      const lngWest = IITC.map.tiles.tileToLng(x, tileParams);
      const lngEast = IITC.map.tiles.tileToLng(x + 1, tileParams);

      this.debugTiles.create(tile_id, [
        [latSouth, lngWest],
        [latNorth, lngEast],
      ]);
      tiles.push({ tile_id, latNorth, latSouth, lngWest, lngEast });
    }
  }

  // tiles the cache keeps in its store, not in memory, come back first; a refresh started meanwhile takes over
  const refreshId = (this.refreshId = (this.refreshId || 0) + 1);
  if (this.cache?._store) {
    this.cache
      .loadFromStore(tiles.map((tile) => tile.tile_id))
      .catch((e) => log.warn('map data: cannot load stored tiles', e))
      .then(() => {
        if (refreshId === this.refreshId) this.queueTiles(tiles, mapZoom);
      });
  } else {
    this.queueTiles(tiles, mapZoom);
  }
};

/**
 * Renders the tiles of a refresh that are in the cache, and queues the others for download.
 *
 * @function
 * @memberof IITC.map.Request
 * @private
 * @param {Object[]} tiles - The tiles of the view: id and bounds.
 * @param {number} mapZoom
 */
IITC.map.Request.prototype.queueTiles = function (tiles, mapZoom) {
  const tilesToFetchDistance: Record<string, number> = {};

  // map center point - for fetching center tiles first
  const mapCenterPoint = window.map.project(window.map.getCenter(), mapZoom);

  for (const { tile_id, latNorth, latSouth, lngWest, lngEast } of tiles) {
    if (this.cache && this.cache.isFresh(tile_id)) {
      // data is fresh in the cache - just render it
      this.pushRenderQueue(tile_id, this.cache.get(tile_id), 'cache-fresh');
      this.cachedTileCount += 1;
    } else {
      // no fresh data

      // stale data is shown at once, and replaced when the tile comes back
      const stale = this.cache ? this.cache.get(tile_id) : undefined;
      if (stale) {
        this.pushRenderQueue(tile_id, stale, 'cache-stale');
        const guids = renderPasses.get(this);
        if (guids) guids.previewGuids[tile_id] = (stale.gameEntities || []).map((ent: GameEntity) => ent[0]);
      }

      // tile needed. calculate the distance from the centre of the screen, to optimise the load order

      const latCenter = (latNorth + latSouth) / 2;
      const lngCenter = (lngEast + lngWest) / 2;
      const tileLatLng = new L.LatLng(latCenter, lngCenter);

      const tilePoint = window.map.project(tileLatLng, mapZoom);

      const delta = mapCenterPoint.subtract(tilePoint);
      const distanceSquared = delta.x * delta.x + delta.y * delta.y;

      tilesToFetchDistance[tile_id] = distanceSquared;
      this.requestedTileCount += 1;
    }
  }

  // re-order the tile list by distance from the centre of the screen. this should load more relevant data first
  const tilesToFetch = Object.keys(tilesToFetchDistance);
  tilesToFetch.sort(function (a, b) {
    return tilesToFetchDistance[a] - tilesToFetchDistance[b];
  });

  for (const qk of tilesToFetch) {
    this.queuedTiles[qk] = qk;
  }

  this.setStatus('loading', undefined, -1);

  // technically a request hasn't actually finished - however, displayed portal data has been refreshed
  // so as far as plugins are concerned, it should be treated as a finished request
  window.runHooks('requestFinished', { success: true });

  log.debug('done request preparation (cleared out-of-bounds and invalid for zoom, and rendered cached data)');

  if (Object.keys(this.queuedTiles).length > 0) {
    // queued requests - don't start processing the download queue immediately - start it after a short delay
    this.delayProcessRequestQueue(this.DOWNLOAD_DELAY);
  } else {
    // all data was from the cache, nothing queued - run the queue 'immediately' so it handles the end request processing
    this.delayProcessRequestQueue(0);
  }
};

/**
 * Delays the processing of the request queue for fetching map data tiles. The delay is specified in seconds.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {number} seconds - The delay in seconds before starting to process the request queue.
 */
IITC.map.Request.prototype.delayProcessRequestQueue = function (seconds) {
  if (this.timer === undefined) {
    this.timer = setTimeout(() => {
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.processRequestQueue();
      }, seconds * 1000);
    }, 0);
  }
};

/**
 * Processes the request queue for fetching map data tiles. Manages the number of simultaneous tile requests,
 * tile error handling, and updates the request status.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.processRequestQueue = function () {
  // if nothing left in the queue, finish
  if (Object.keys(this.queuedTiles).length === 0) {
    // we leave the renderQueue code to handle ending the render pass now
    // (but we need to make sure it's not left without it's timer running!)
    if (!this.renderQueuePaused) {
      this.startQueueTimer(this.RENDER_PAUSE);
    }

    return;
  }

  // create a list of tiles that aren't requested over the network
  const pendingTiles: string[] = [];
  for (const id in this.queuedTiles) {
    if (!(id in this.requestedTiles)) {
      pendingTiles.push(id);
    }
  }

  // log.log('- request state: '+Object.keys(this.requestedTiles).length+' tiles in '+this.activeRequestCount+' active requests, '+pendingTiles.length+' tiles queued');

  const requestBuckets = this.MAX_REQUESTS - this.activeRequestCount;
  if (pendingTiles.length > 0 && requestBuckets > 0) {
    const requestBucketSize = Math.min(this.NUM_TILES_PER_REQUEST, Math.max(5, Math.ceil(pendingTiles.length / requestBuckets)));
    for (let bucket = 0; bucket < requestBuckets; bucket++) {
      // if the tiles for this request have had several retries, use smaller requests
      // maybe some of the tiles caused all the others to error? no harm anyway, and it may help...
      let numTilesThisRequest = Math.min(requestBucketSize, pendingTiles.length);

      let id = pendingTiles[0];
      let retryTotal = this.tileErrorCount[id] || 0;
      for (let i = 1; i < numTilesThisRequest; i++) {
        id = pendingTiles[i];
        retryTotal += this.tileErrorCount[id] || 0;
        if (retryTotal > this.MAX_TILE_RETRIES) {
          numTilesThisRequest = i;
          break;
        }
      }

      const tiles = pendingTiles.splice(0, numTilesThisRequest);
      if (tiles.length > 0) {
        this.sendTileRequest(tiles);
      }
    }
  }

  // update status
  const pendingTileCount = this.requestedTileCount - (this.successTileCount + this.failedTileCount + this.staleTileCount);
  const longText =
    `Tiles: ${this.cachedTileCount} cached, ` +
    `${this.successTileCount} loaded, ` +
    (this.staleTileCount ? this.staleTileCount + ' stale, ' : '') +
    (this.failedTileCount ? this.failedTileCount + ' failed, ' : '') +
    `${pendingTileCount} remaining`;

  const progress = this.requestedTileCount > 0 ? (this.requestedTileCount - pendingTileCount) / this.requestedTileCount : undefined;
  this.setStatus('loading', longText, progress);
};

/**
 * Sends requests for a group of tiles to the server.
 * Updates the debugTiles state and manages the count of active requests.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {Array} tiles - An array of tile identifiers to request.
 */
IITC.map.Request.prototype.sendTileRequest = function (tiles) {
  const tilesList: string[] = [];

  for (const id of tiles) {
    this.debugTiles.setState(id, 'requested');

    this.requestedTiles[id] = true;

    if (id in this.queuedTiles) {
      tilesList.push(id);
    } else {
      log.warn(`no queue entry for tile id ${id}`);
    }
  }

  const data = { tileKeys: tilesList };

  this.activeRequestCount += 1;

  // NOTE: don't add the request with window.request.add, as we don't want the abort handling to apply to map data any more
  window.postAjax(
    'getEntities',
    data,
    (data: unknown) => {
      this.handleResponse(data, tiles, true);
    }, // request successful callback
    () => {
      this.handleResponse(undefined, tiles, false);
    } // request failed callback
  );
};

/**
 * Re-queues a tile for data fetching in case of an error or timeouts.
 * Handles retry limits and uses stale data if available.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {string} id - The tile identifier.
 * @param {boolean} error - Flag indicating whether the tile fetch encountered an error.
 */
IITC.map.Request.prototype.requeueTile = function (id, error) {
  if (id in this.queuedTiles) {
    // tile is currently wanted...

    // first, see if the error can be ignored due to retry counts
    if (error) {
      this.tileErrorCount[id] = (this.tileErrorCount[id] || 0) + 1;
      if (this.tileErrorCount[id] <= this.MAX_TILE_RETRIES) {
        // retry limit low enough - clear the error flag
        error = false;
      }
    }

    if (error) {
      // if error is still true, retry limit hit. use stale data from cache if available
      const data = this.cache ? this.cache.get(id) : undefined;
      if (data) {
        // we have cached data - use it, even though it's stale
        this.pushRenderQueue(id, data, 'cache-stale');
        this.staleTileCount += 1;
      } else {
        // no cached data
        this.debugTiles.setState(id, 'error');
        this.failedTileCount += 1;
      }
      // and delete from the pending requests...
      delete this.queuedTiles[id];
    } else {
      // if false, was a 'timeout' or we're retrying, so unlimited retries (as the stock site does)
      this.debugTiles.setState(id, 'retrying');

      // FIXME? it's nice to move retried tiles to the end of the request queue. however, we don't actually have a
      // proper queue, just an object with guid as properties. Javascript standards don't guarantee the order of properties
      // within an object. however, all current browsers do keep property order, and new properties are added at the end.
      // therefore, delete and re-add the requeued tile and it will be added to the end of the queue
      delete this.queuedTiles[id];
      this.queuedTiles[id] = id;
    }
  } // else the tile wasn't currently wanted (an old non-cancelled request) - ignore
};

/**
 * Handles the response from the server for tile data requests.
 * Processes success and error cases, manages retries for failed tiles, and updates the render queue with new data.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {Object} data - The response data from the server.
 * @param {Array} tiles - The array of requested tile identifiers.
 * @param {boolean} success - Flag indicating if the request was successful.
 */
IITC.map.Request.prototype.handleResponse = function (data, tiles, success) {
  this.activeRequestCount -= 1;

  const successTiles: string[] = [];
  const errorTiles: string[] = [];
  const retryTiles: string[] = [];
  const timeoutTiles: string[] = [];
  let unaccountedTiles = tiles.slice(0); // Clone

  if (!success || !data || !data.result) {
    log.warn('Request.handleResponse: request failed - requeuing...' + (data && data.error ? ' error: ' + data.error : ''));

    // request failed - requeue all the tiles(?)

    if (data && data.error && data.error === 'RETRY') {
      // the server can sometimes ask us to retry a request. this is botguard related, I believe

      for (const id of tiles) {
        retryTiles.push(id);
        this.debugTiles.setState(id, 'retrying');
      }

      window.runHooks('requestFinished', { success: false });
    } else {
      for (const id of tiles) {
        errorTiles.push(id);
        this.debugTiles.setState(id, 'request-fail');
      }

      window.runHooks('requestFinished', { success: false });
    }
    unaccountedTiles = [];
  } else {
    // TODO: use result.minLevelOfDetail ??? stock site doesn't use it yet...

    const m = data.result.map;

    for (const id in m) {
      const val = m[id];
      unaccountedTiles.splice(unaccountedTiles.indexOf(id), 1);
      if ('error' in val) {
        // server returned an error for this individual data tile

        if (val.error === 'TIMEOUT') {
          // TIMEOUT errors for individual tiles are quite common. used to be unlimited retries, but not any more
          timeoutTiles.push(id);
        } else {
          log.warn(`map data tile ${id} failed: error==${val.error}`);
          errorTiles.push(id);
          this.debugTiles.setState(id, 'tile-fail');
        }
      } else {
        // no error for this data tile - process it
        successTiles.push(id);

        // store the result in the cache
        this.cache?.store(id, val);

        // if this tile was in the render list, render it
        // (requests aren't aborted when new requests are started, so it's entirely possible we don't want to render it!)
        if (id in this.queuedTiles) {
          this.pushRenderQueue(id, val, 'ok');

          delete this.queuedTiles[id];
          this.successTileCount += 1;
        } // else we don't want this tile (from an old non-cancelled request) - ignore
      }
    }

    window.runHooks('requestFinished', { success: true });
  }

  // set the queue delay based on any errors or timeouts
  // NOTE: retryTimes are retried at the regular delay - no longer wait as for error/timeout cases
  let nextQueueDelay: number;
  if (errorTiles.length > 0) {
    nextQueueDelay = this.BAD_REQUEST_RUN_QUEUE_DELAY;
  } else if (unaccountedTiles.length > 0) {
    nextQueueDelay = this.EMPTY_RESPONSE_RUN_QUEUE_DELAY;
  } else if (timeoutTiles.length > 0) {
    nextQueueDelay = this.TIMEOUT_REQUEST_RUN_QUEUE_DELAY;
  } else {
    nextQueueDelay = this.RUN_QUEUE_DELAY;
  }
  let statusMsg = 'getEntities status: ' + tiles.length + ' tiles: ';
  statusMsg += successTiles.length + ' successful';
  if (retryTiles.length) statusMsg += ', ' + retryTiles.length + ' retried';
  if (timeoutTiles.length) statusMsg += ', ' + timeoutTiles.length + ' timed out';
  if (errorTiles.length) statusMsg += ', ' + errorTiles.length + ' failed';
  if (unaccountedTiles.length) statusMsg += ', ' + unaccountedTiles.length + ' unaccounted';
  statusMsg += '. delay ' + nextQueueDelay + ' seconds';
  log.debug(statusMsg);

  // requeue any 'timeout' tiles immediately
  if (timeoutTiles.length > 0) {
    for (const id of timeoutTiles) {
      delete this.requestedTiles[id];

      this.requeueTile(id, true);
    }
  }

  if (retryTiles.length > 0) {
    for (const id of retryTiles) {
      delete this.requestedTiles[id];

      this.requeueTile(id, false); // tiles from a error==RETRY request are requeued without counting it as an error
    }
  }

  if (errorTiles.length > 0) {
    for (const id of errorTiles) {
      delete this.requestedTiles[id];
      this.requeueTile(id, true);
    }
  }

  if (unaccountedTiles.length > 0) {
    for (const id of unaccountedTiles) {
      delete this.requestedTiles[id];
      this.requeueTile(id, true);
    }
  }

  for (const id of successTiles) {
    delete this.requestedTiles[id];
  }

  this.delayProcessRequestQueue(nextQueueDelay);
};

/**
 * Resets the render queue, clearing existing queued render tasks and stopping any active timer.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.resetRenderQueue = function () {
  this.renderQueue = [];

  if (this.renderQueueTimer) {
    clearTimeout(this.renderQueueTimer);
    this.renderQueueTimer = undefined;
  }
  this.renderQueuePaused = false;
};

/**
 * Pushes a tile to the render queue for processing. The queue is processed to render entities on the map.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {string} id - The identifier of the tile.
 * @param {Object} data - Data associated with the tile, including game entity GUIDs and entities.
 * @param {string} status - The status of the tile, such as 'render-queue'.
 */
IITC.map.Request.prototype.pushRenderQueue = function (id, data, status) {
  this.debugTiles.setState(id, 'render-queue');
  let guids = renderPasses.get(this);
  if (!guids) renderPasses.set(this, (guids = { tileGuids: {}, previewGuids: {} }));
  guids.tileGuids[id] = (data.gameEntities || []).map((ent) => ent[0]);
  this.renderQueue.push({
    id: id,
    // the data in the render queue is modified as we go, so we need to copy the values of the arrays. just storing the reference would modify the data in the cache!
    deleted: (data.deletedGameEntityGuids || []).slice(0),
    entities: (data.gameEntities || []).slice(0),
    status: status,
  });

  if (!this.renderQueuePaused) {
    this.startQueueTimer(this.RENDER_PAUSE);
  }
};

/**
 * Starts a timer to process the render queue after a specified delay.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {number} delay - The delay in seconds before processing the render queue.
 */
IITC.map.Request.prototype.startQueueTimer = function (delay) {
  if (this.renderQueueTimer === undefined) {
    this.renderQueueTimer = setTimeout(() => {
      this.renderQueueTimer = setTimeout(
        () => {
          this.renderQueueTimer = undefined;
          this.processRenderQueue();
        },
        (delay || 0) * 1000
      );
    }, 0);
  }
};

/**
 * Pauses or resumes the render queue processing. When paused, the queue timer is cleared.
 *
 * @function
 * @memberof IITC.map.Request
 * @param {boolean} pause - Flag indicating whether to pause (true) or resume (false) the render queue processing.
 */
IITC.map.Request.prototype.pauseRenderQueue = function (pause) {
  this.renderQueuePaused = pause;
  if (pause) {
    if (this.renderQueueTimer) {
      clearTimeout(this.renderQueueTimer);
      this.renderQueueTimer = undefined;
    }
  } else {
    if (this.renderQueue.length > 0) {
      this.startQueueTimer(this.RENDER_PAUSE);
    }
  }
};

/**
 * Processes the render queue, rendering entities on the map.
 * This function handles both the rendering of new entities and the deletion of old ones.
 * It ensures that the quantity of entities processed per cycle does not exceed a set limit.
 *
 * @function
 * @memberof IITC.map.Request
 */
IITC.map.Request.prototype.processRenderQueue = function () {
  let drawEntityLimit = this.RENDER_BATCH_SIZE;
  const sliced = Boolean(IITC.map.vectors);
  const step = sliced ? this.RENDER_SLICE_STEP : Infinity;
  const start = performance.now();

  // TODO: we don't take account of how many of the entities are actually new/removed - they
  //  could already be drawn and not changed. will see how it works like this...
  while (drawEntityLimit > 0 && this.renderQueue.length > 0 && !(sliced && performance.now() - start > this.RENDER_SLICE_TIME)) {
    const current = this.renderQueue[0];

    if (current.deleted.length > 0) {
      const deleteThisPass = current.deleted.splice(0, Math.min(drawEntityLimit, step));
      drawEntityLimit -= deleteThisPass.length;
      this.renderer.processDeletedGameEntityGuids(deleteThisPass);
    }

    if (drawEntityLimit > 0 && current.entities.length > 0) {
      const drawThisPass = current.entities.splice(0, Math.min(drawEntityLimit, step));
      drawEntityLimit -= drawThisPass.length;
      this.renderer.processGameEntities(drawThisPass, 'extended');
    }

    if (current.deleted.length === 0 && current.entities.length === 0) {
      this.renderQueue.splice(0, 1);
      this.debugTiles.setState(current.id, current.status);
    }
  }

  if (this.renderQueue.length > 0) {
    this.startQueueTimer(sliced ? 0 : this.RENDER_PAUSE);
  } else if (Object.keys(this.queuedTiles).length === 0) {
    // an entity of stale data shown while its tile loaded was seen, though the tile came back without it (a link or
    // field destroyed since): unless another tile still has it, it is not seen, and goes with the others not seen
    const pass = renderPasses.get(this);
    renderPasses.delete(this);
    const gone: string[] = [];
    for (const id in pass?.previewGuids) {
      const now = new Set(pass.tileGuids[id] || []);
      for (const guid of pass.previewGuids[id]) if (!now.has(guid)) gone.push(guid);
    }
    if (pass && gone.length) {
      const kept = new Set(Object.values(pass.tileGuids).flat());
      for (const guid of gone) {
        if (kept.has(guid)) continue;
        // a renderer a plugin put in may keep no such sets
        delete this.renderer.seenPortalsGuid?.[guid];
        delete this.renderer.seenLinksGuid?.[guid];
        delete this.renderer.seenFieldsGuid?.[guid];
      }
    }
    this.renderer.endRenderPass();

    const endTime = Date.now();
    const duration = (endTime - this.refreshStartTime) / 1000;

    log.debug(`finished requesting data! (took ${duration} seconds to complete)`);

    window.runHooks('mapDataRefreshEnd', {});

    const longStatus =
      `Tiles: ${this.cachedTileCount} cached, ` +
      `${this.successTileCount} loaded, ` +
      (this.staleTileCount ? this.staleTileCount + ' stale, ' : '') +
      (this.failedTileCount ? this.failedTileCount + ' failed, ' : '') +
      `in ${duration} seconds`;

    // refresh timer based on time to run this pass, with a minimum of REFRESH seconds
    const minRefresh = window.map.getZoom() > 12 ? this.REFRESH_CLOSE : this.REFRESH_FAR;
    const refreshTimer = Math.max(minRefresh, duration * this.FETCH_TO_REFRESH_FACTOR);
    this.refreshOnTimeout(refreshTimer);
    this.setStatus(this.failedTileCount ? 'errors' : this.staleTileCount ? 'out of date' : 'done', longStatus);
  }
};

IITC.registerLegacyAliases(IITC.map, {
  MapDataRequest: 'Request',
});
