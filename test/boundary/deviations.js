/**
 * Boundary tests pin down what plugins see of core. Their baseline is upstream (origin/master); where this
 * fork changes that behaviour on purpose, the expectation is listed here with both values and the reason,
 * so the boundary specs state each deviation instead of silently following the fork.
 *
 * `npm run test:upstream` runs the boundary specs on upstream's code, at the upstream commit last merged, with
 * IITC_BOUNDARY_BASELINE=upstream, to check that they still describe upstream (see test/boundary/README.md).
 */

/* global process */
export const UPSTREAM = process.env.IITC_BOUNDARY_BASELINE === 'upstream';

export const deviations = {
  // portal details stay usable longer; they are dropped sooner when map data or COMM shows a change
  detailsFreshAge: {
    upstream: 3 * 60,
    fork: 15 * 60,
    why: 'fewer getPortalDetails requests; the iitc.portalDetailsFreshAge option, 15 minutes by default',
  },
  detailsMaxAge: {
    upstream: 5 * 60,
    fork: 17 * 60,
    why: 'entries are kept 2 minutes past their fresh age, as upstream keeps them past its 3 minutes',
  },
  commDropsStaleDetails: {
    upstream: false,
    fork: true,
    why: 'a game message in COMM newer than the cached details drops them, as newer map data already does',
  },
  reloadsSelectedWhenStale: {
    upstream: false,
    fork: true,
    why: 'the selected portal is reloaded once its details go stale, not only when it is selected again',
  },
  // map data tiles: positions and names barely change, links, fields and levels are kept in step by COMM
  mapDataFreshAge: {
    upstream: 3 * 60,
    fork: 15 * 60,
    why: 'fewer getEntities requests; the iitc.mapDataFreshAge option, 15 minutes by default, and COMM marks changed tiles stale',
  },
  mapDataMaxAge: {
    upstream: 5 * 60,
    fork: 7 * 24 * 60 * 60,
    why: 'stale tiles are kept, and stored across restarts, to be shown at once while they are fetched again',
  },
  mapDataStaleWhileLoading: {
    upstream: false,
    fork: true,
    why: 'a stale tile is rendered as soon as a refresh starts, instead of only when fetching it again fails',
  },
  commMarksTilesStale: {
    upstream: false,
    fork: true,
    why: 'a game message in COMM newer than a cached tile, naming one of its portals, makes the tile be fetched again',
  },
  // with the WebGL option on, text label markers of registered icon classes have no element
  labelMarkerElement: {
    upstream: true,
    fork: false,
    why: 'Portal Names and Portal Levels labels are drawn by IITC.map.GLLabelLayer, not as DOM elements (iitc.glVectors only)',
  },
  // upstream bugs fixed
  passcodeShortOther: {
    upstream: 'throws',
    fork: 'lists the other rewards, escaped',
    why: 'formatPasscodeShort gave escapeHtmlSpecialChars to map(), which passed the index as its allowedTags and threw',
  },
  canvasIconClick: {
    upstream: { icon: 0, threw: true },
    fork: { icon: 1, threw: false },
    why: 'L.CanvasIconLayer called L.DomEvent.fakeStop, which Leaflet 1.8 removed, so a click on an icon threw (IITC-CE #838)',
  },
  alertAnyValue: {
    upstream: ['throws', 'throws', ''],
    fork: ['1', 'hello', 'null'],
    why: "alert gave a value that is not a string to convertTextToTableMagic, which threw (null showed nothing); the browser's alert shows its string (IITC-CE #533)",
  },
  redeemShortNamesAdded: {
    upstream: {},
    fork: { 'heat sink': 'H', 'multi-hack': 'M', 'softbank ultra link': 'SBUL', 'ito en transmuter (+)': 'ITO+', 'ito en transmuter (-)': 'ITO-' },
    why: 'the short passcode summary named items by their long names, as the table did not know the names they are given with now (IITC-CE #587)',
  },
  redeemBlockedRequest: {
    upstream: 'throws',
    fork: 'tells that no status code was returned',
    why: 'the error callback of a blocked request gets no response, and read its status',
  },
};

/**
 * The value a boundary spec expects for a deviation, for the baseline being tested.
 *
 * @param {keyof typeof deviations} name
 */
export const expected = (name) => (UPSTREAM ? deviations[name].upstream : deviations[name].fork);
