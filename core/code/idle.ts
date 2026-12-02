/**
 * @file Contains functions and logic to handle the idle state of the user.
 * @module idle
 */

declare global {
  interface Window {
    idleTime: number;
    _idleTimeLimit: number;
    /** Called in order when the user comes back from idle; plugins may read and replace the list. */
    _onResumeFunctions: (() => void)[];
    idleReset(): void;
    idleSet(): void;
    setupIdle(): void;
    isIdle(): boolean;
    addResumeFunction(f: () => void): void;
  }
}

// the prefixed forms of document.hidden of older browsers
type PrefixedDocument = Document & { webkitHidden?: boolean; mozHidden?: boolean; msHidden?: boolean };

/**
 * Total time of user inactivity in seconds.
 *
 * @name idleTime
 * @type {number}
 */
window.idleTime = 0;
window._idleTimeLimit = window.MAX_IDLE_TIME;

const IDLE_POLL_TIME = 10;

const idlePoll = function () {
  const wasIdle = window.isIdle();
  window.idleTime += IDLE_POLL_TIME;

  const doc: PrefixedDocument = document;
  const hidden = doc.hidden || doc.webkitHidden || doc.mozHidden || doc.msHidden || false;
  if (hidden) {
    window._idleTimeLimit = window.REFRESH; // set a small time limit before entering idle mode
  }
  if (!wasIdle && window.isIdle()) {
    log.debug('idlePoll: entering idle mode');
  }
};

setInterval(idlePoll, IDLE_POLL_TIME * 1000);

/**
 * Resets the idle timer. This function is called when the user becomes active after being idle.
 *
 * @function idleReset
 */
window.idleReset = function () {
  // update immediately when the user comes back
  if (window.isIdle()) {
    log.debug('idleReset: leaving idle mode');
    window.idleTime = 0;
    window._onResumeFunctions.forEach(function (f) {
      f();
    });
  }
  window.idleTime = 0;
  window._idleTimeLimit = window.MAX_IDLE_TIME;
};

/**
 * Sets the idle state immediately, regardless of the actual idle time.
 *
 * @function idleSet
 */
window.idleSet = function () {
  const wasIdle = window.isIdle();

  window._idleTimeLimit = 0; // a zero time here will cause idle to start immediately

  if (!wasIdle && window.isIdle()) {
    log.debug('idleSet: entering idle mode');
  }
};

// only reset idle on mouse move where the coordinates are actually different.
// some browsers send the event when not moving!
let _lastMouseX = -1,
  _lastMouseY = -1;
const idleMouseMove = function (e: MouseEvent) {
  const dX = _lastMouseX - e.clientX;
  const dY = _lastMouseY - e.clientY;
  const deltaSquared = dX * dX + dY * dY;
  // only treat movements over 3 pixels as enough to reset us
  if (deltaSquared > 3 * 3) {
    _lastMouseX = e.clientX;
    _lastMouseY = e.clientY;
    window.idleReset();
  }
};

/**
 * Initializes the idle handling setup, attaching necessary event listeners.
 *
 * @function setupIdle
 */
window.setupIdle = function () {
  document.body.addEventListener('keypress', window.idleReset);
  document.body.addEventListener('mousemove', idleMouseMove);

  // a hidden page goes idle within REFRESH seconds, so resume as soon as it is visible again
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) window.idleReset();
  });
};

/**
 * Checks if the user is currently idle.
 *
 * @function isIdle
 * @returns {boolean} True if the user is idle, false otherwise.
 */
window.isIdle = function () {
  return window.idleTime >= window._idleTimeLimit;
};

window._onResumeFunctions = [];

/**
 * Registers a function to be called when the user resumes from being idle.
 *
 * @function addResumeFunction
 * @param {Function} f The function to be executed on resume.
 */
window.addResumeFunction = function (f: () => void) {
  window._onResumeFunctions.push(f);
};
