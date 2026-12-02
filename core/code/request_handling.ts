/**
 * @file This file contains functions and variables related to request handling in IITC.
 * Note: only meant for portal/links/fields request, everything else does not count towards “loading”
 * @module request_handling
 */

/** `window.requests`: a function with nothing to do, kept for the members on it. */
interface Requests {
  (): void;
  /** time of the last automatic refresh, in milliseconds */
  _lastRefreshTime: number;
  _onRefreshFunctions: (() => void)[];
  add(ajax: JQuery.jqXHR): void;
  remove(ajax: JQuery.jqXHR): void;
  abort(): void;
  _callOnRefreshFunctions(): void;
  addRefreshFunction(f: () => void): void;
}

declare global {
  interface Window {
    /** The map data requests under way, as postAjax gives them. */
    activeRequests: JQuery.jqXHR[];
    failedRequestCount: number;
    statusTotalMapTiles: number;
    statusCachedMapTiles: number;
    statusSuccessMapTiles: number;
    statusStaleMapTiles: number;
    statusErrorMapTiles: number;
    requests: Requests;
    refreshTimeout: ReturnType<typeof setTimeout> | undefined;
    startRefreshTimeout(override?: number): void;
  }
}

window.activeRequests = [];
window.failedRequestCount = 0;
window.statusTotalMapTiles = 0;
window.statusCachedMapTiles = 0;
window.statusSuccessMapTiles = 0;
window.statusStaleMapTiles = 0;
window.statusErrorMapTiles = 0;

/**
 * Manages and tracks active requests within the application.
 * @namespace window.requests
 */
window.requests = function () {} as Requests;

// time of last refresh
window.requests._lastRefreshTime = 0;

/**
 * Adds an AJAX request to the activeRequests array and updates the status.
 *
 * @function window.requests.add
 * @param {jqXHR} ajax - The jQuery wrapped XMLHttpRequest object.
 */
window.requests.add = function (ajax: JQuery.jqXHR) {
  window.activeRequests.push(ajax);
  IITC.statusbar.map.update();
};

/**
 * Removes an AJAX request from the activeRequests array and updates the status.
 *
 * @function window.requests.remove
 * @param {jqXHR} ajax - The jQuery wrapped XMLHttpRequest object.
 */
window.requests.remove = function (ajax: JQuery.jqXHR) {
  window.activeRequests.splice(window.activeRequests.indexOf(ajax), 1);
  IITC.statusbar.map.update();
};

/**
 * Aborts all active AJAX requests and resets related variables and status.
 *
 * @function window.requests.abort
 */
window.requests.abort = function () {
  // an aborted request removes itself from the list, through its error callback
  window.activeRequests.forEach(function (actReq) {
    if (actReq) actReq.abort();
  });

  window.activeRequests = [];
  window.failedRequestCount = 0;

  IITC.statusbar.map.update();
};

/**
 * Sets a timeout for the next automatic refresh of data. Ensures only one timeout is queued.
 * Can use an override time in milliseconds.
 * Especially useful if a little delay is required, for example when zooming.
 *
 * @function startRefreshTimeout
 * @param {number} [override] - Optional override time in milliseconds for the next refresh.
 */
window.startRefreshTimeout = function (override?: number) {
  // may be required to remove 'paused during interaction' message in
  // status bar
  IITC.statusbar.map.update();
  if (window.refreshTimeout) clearTimeout(window.refreshTimeout);
  if (override === -1) return; // don't set a new timeout

  let t = 0;
  if (override) {
    t = override;
    // ensure override can't cause too fast a refresh if repeatedly used (e.g. lots of scrolling/zooming)
    let timeSinceLastRefresh = new Date().getTime() - window.requests._lastRefreshTime;
    if (timeSinceLastRefresh < 0) timeSinceLastRefresh = 0; // in case of clock adjustments
    if (timeSinceLastRefresh < window.MINIMUM_OVERRIDE_REFRESH * 1000) {
      t = window.MINIMUM_OVERRIDE_REFRESH * 1000 - timeSinceLastRefresh;
    }
  } else {
    t = window.REFRESH * 1000;

    const adj = window.ZOOM_LEVEL_ADJ * (18 - window.map.getZoom());
    if (adj > 0) t += adj * 1000;
  }

  window.refreshTimeout = setTimeout(window.requests._callOnRefreshFunctions, t);
  IITC.statusbar.map.update();
};

window.requests._onRefreshFunctions = [];

/**
 * Calls each function in the _onRefreshFunctions array, handling the automatic refresh process.
 *
 * @private
 * @function window.requests._callOnRefreshFunctions
 */
window.requests._callOnRefreshFunctions = function () {
  window.startRefreshTimeout();

  if (window.isIdle()) {
    IITC.statusbar.map.update();
    return;
  }

  window.requests._lastRefreshTime = new Date().getTime();

  window.requests._onRefreshFunctions.forEach(function (f) {
    f();
  });
};

/**
 * Adds a function to the list of functions to be called on each automatic refresh.
 *
 * @function window.requests.addRefreshFunction
 * @param {Function} f - The function to add to the refresh process.
 */
window.requests.addRefreshFunction = function (f: () => void) {
  window.requests._onRefreshFunctions.push(f);
};
