/**
 * @file Decode the on-network array entity format into an object format closer to that used before
 * makes much more sense as an object, means that existing code didn't need to change, and it's what the
 * stock intel site does internally too (the array format is only on the network)
 *
 * @module entity_decode
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an entity as the Intel server sends it
type EntityArray = any[];

/** A mod on a portal. */
export interface PortalMod {
  owner: string;
  name: string;
  rarity: string;
  /** stat name to value; the server sends numbers as strings for some stats */
  stats: Record<string, string | number>;
}

/** A resonator on a portal. */
export interface PortalResonator {
  owner: string;
  level: number | string;
  energy: number | string;
}

/** Artifact types at a portal: type to extra data (none known so far). */
export interface ArtifactBrief {
  fragment: Record<string, unknown[]>;
  target: Record<string, unknown[]>;
}

/** The shards at a portal, from its details. */
export interface ArtifactDetail {
  type: string;
  displayName: string;
  fragments: Array<number | string>;
}

/** What the agent did at a portal: a bit field and its bits. */
export interface PortalHistory {
  _raw: number;
  visited: boolean;
  captured: boolean;
  scoutControlled: boolean;
}

/** The data of a placeholder portal, made from the ends of links and fields: team and position only. */
export interface PortalCoreData {
  /** team as the server sends it ('E', 'R', 'N', 'M'), or its name */
  team: string;
  latE6: number;
  lngE6: number;
}

/** The data of a portal in map data tiles: the core data and a summary. */
export interface PortalSummaryData extends PortalCoreData {
  level: number;
  health: number;
  resCount: number;
  image: string;
  title: string;
  ornaments: string[];
  mission: boolean;
  mission50plus: boolean;
  artifactBrief: ArtifactBrief | null;
  timestamp: number;
}

/** The full details of a portal, from getPortalDetails: the summary, mods, resonators, owner, shards, history. */
export interface PortalDetails extends PortalSummaryData {
  mods: Array<PortalMod | null>;
  resonators: Array<PortalResonator | null>;
  owner: string;
  artifactDetail: ArtifactDetail | null;
  history?: PortalHistory;
}

/** A portal as decoded from an array of any length: the fields of each level of detail come with the data that has them. */
export type DecodedPortal = PortalCoreData & Partial<Omit<PortalDetails, keyof PortalCoreData>>;

export type PortalDetailLevel = 'core' | 'summary' | 'detailed' | 'extended' | 'anyknown';

interface DecodeArray {
  (): void;
  dataLen: Record<PortalDetailLevel, number[]>;
  // the level of detail asked is the one expected; undefined comes back when no array is given
  portal(a: EntityArray, details: 'summary'): PortalSummaryData;
  portal(a: EntityArray, details: 'detailed' | 'extended'): PortalDetails;
  portal(a: EntityArray, details?: PortalDetailLevel): DecodedPortal;
  portalSummary(a: EntityArray): PortalSummaryData;
  portalDetail(a: EntityArray): PortalDetails;
}

declare global {
  interface Window {
    decodeArray: DecodeArray;
  }
}

/**
 * @namespace window.decodeArray
 */
window.decodeArray = function () {} as DecodeArray;

/**
 * Copies the fields of `source` that are not undefined, as jQuery.extend did: a field the array
 * does not have is left out of the portal data, not set to undefined
 */
function extendDefined(target: object, source: object) {
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) (target as Record<string, unknown>)[key] = value;
  }
}

/**
 * Parses a mod array into an object.
 *
 * @function parseMod
 * @param {Array} arr - The mod array.
 * @returns {Object|null} Parsed mod object or null if the input is falsy.
 */
function parseMod(arr: EntityArray | null): PortalMod | null {
  if (!arr) {
    return null;
  }
  return {
    owner: arr[0],
    name: arr[1],
    rarity: arr[2],
    stats: arr[3],
  };
}

/**
 * Parses a resonator array into an object.
 *
 * @function parseResonator
 * @param {Array} arr - The resonator array.
 * @returns {Object|null} Parsed resonator object or null if the input is falsy.
 */
function parseResonator(arr: EntityArray | null): PortalResonator | null {
  if (!arr) {
    return null;
  }
  return {
    owner: arr[0],
    level: arr[1],
    energy: arr[2],
  };
}

/**
 * Parses an artifact brief array into an object.
 * @function parseArtifactBrief
 * @param {Array} arr - The artifact brief array.
 * @returns {Object|null} Parsed artifact brief object or null if the input is falsy.
 */
function parseArtifactBrief(arr: EntityArray | null): ArtifactBrief | null {
  if (!arr) {
    return null;
  }

  // array index 0 is for fragments at the portal. index 1 is for target portals
  // each of those is two dimensional - not sure why. part of this is to allow for multiple types of artifacts,
  // with their own targets, active at once - but one level for the array is enough for that

  // making a guess - first level is for different artifact types, second index would allow for
  // extra data for that artifact type

  function decodeArtifactArray(arr: EntityArray) {
    const result: Record<string, unknown[]> = {};
    for (let i = 0; i < arr.length; i++) {
      // we'll use the type as the key - and store any additional array values as the value
      // that will be an empty array for now, so only object keys are useful data
      result[arr[i][0]] = arr[i].slice(1);
    }
    return result;
  }

  return {
    fragment: decodeArtifactArray(arr[0]),
    target: decodeArtifactArray(arr[1]),
  };
}

/**
 * Parses an artifact detail array into an object.
 *
 * @function parseArtifactDetail
 * @param {Array} arr - The artifact detail array.
 * @returns {Object|null} Parsed artifact detail object or null if the input is falsy.
 */
function parseArtifactDetail(arr: EntityArray | null): ArtifactDetail | null {
  if (!arr) {
    return null;
  }
  // empty artifact data is pointless - ignore it
  if (arr.length === 3 && arr[0] === '' && arr[1] === '' && arr[2].length === 0) {
    return null;
  }
  return {
    type: arr[0],
    displayName: arr[1],
    fragments: arr[2],
  };
}

/**
 * Parses a history detail bit array into an object.
 *
 * @function parseHistoryDetail
 * @param {number} bitarray - The history detail bit array.
 * @returns {Object} Parsed history detail object.
 */
function parseHistoryDetail(bitarray: number): PortalHistory {
  return {
    _raw: bitarray,
    visited: !!(bitarray & 1),
    captured: !!(bitarray & 2),
    scoutControlled: !!(bitarray & 4),
  };
}

// there's also a 'placeholder' portal - generated from the data in links/fields. only has team/lat/lng

const CORE_PORTAL_DATA_LENGTH = 4;

/**
 * Parses the core portal data from an array.
 *
 * @function corePortalData
 * @param {Array} a - The portal data array.
 * @returns {Object} An object containing the core data of a portal.
 */
function corePortalData(a: EntityArray): PortalCoreData {
  return {
    // a[0] == type (always 'p')
    team: a[1],
    latE6: a[2],
    lngE6: a[3],
  };
}

const SUMMARY_PORTAL_DATA_LENGTH = 14;
const DETAILED_PORTAL_DATA_LENGTH = SUMMARY_PORTAL_DATA_LENGTH + 4;
const EXTENDED_PORTAL_DATA_LENGTH = DETAILED_PORTAL_DATA_LENGTH + 1;

/**
 * Parses the summary portal data from an array.
 *
 * @function summaryPortalData
 * @param {Array} a - The portal data array.
 * @returns {Object} An object containing the summary data of a portal.
 */
function summaryPortalData(a: EntityArray): Omit<PortalSummaryData, keyof PortalCoreData> {
  return {
    level: a[4],
    health: a[5],
    resCount: a[6],
    image: a[7],
    title: a[8],
    ornaments: a[9],
    mission: a[10],
    mission50plus: a[11],
    artifactBrief: parseArtifactBrief(a[12]),
    timestamp: a[13],
  };
}

/**
 * Parses the detailed portal data from an array.
 *
 * @function detailsPortalData
 * @param {Array} a - The portal data array.
 * @returns {Object} An object containing the detailed data of a portal.
 */
function detailsPortalData(a: EntityArray): Pick<PortalDetails, 'mods' | 'resonators' | 'owner' | 'artifactDetail'> {
  return {
    mods: a[SUMMARY_PORTAL_DATA_LENGTH].map(parseMod),
    resonators: a[SUMMARY_PORTAL_DATA_LENGTH + 1].map(parseResonator),
    owner: a[SUMMARY_PORTAL_DATA_LENGTH + 2],
    artifactDetail: parseArtifactDetail(a[SUMMARY_PORTAL_DATA_LENGTH + 3]),
  };
}

/**
 * Parses the extended portal data from an array.
 * @function extendedPortalData
 * @param {Array} a - The portal data array.
 * @returns {Object} An object containing the extended data of a portal.
 */
function extendedPortalData(a: EntityArray): { history: PortalHistory } {
  return {
    history: parseHistoryDetail(a[DETAILED_PORTAL_DATA_LENGTH] || 0),
  };
}

window.decodeArray.dataLen = {
  core: [CORE_PORTAL_DATA_LENGTH],
  summary: [SUMMARY_PORTAL_DATA_LENGTH],
  detailed: [EXTENDED_PORTAL_DATA_LENGTH, DETAILED_PORTAL_DATA_LENGTH],
  extended: [EXTENDED_PORTAL_DATA_LENGTH, SUMMARY_PORTAL_DATA_LENGTH],
  anyknown: [CORE_PORTAL_DATA_LENGTH, SUMMARY_PORTAL_DATA_LENGTH, DETAILED_PORTAL_DATA_LENGTH, EXTENDED_PORTAL_DATA_LENGTH],
};

/**
 * Decodes an array of portal data into a more detailed object format.
 *
 * @function window.decodeArray.portal
 * @param {Array} a - Array containing portal data.
 * @param {string} [details='anyknown'] - The level of detail to decode.
 *                                        Can be 'core', 'summary', 'detailed', 'extended', or 'anyknown'.
 * @returns {Object} An object containing decoded portal data.
 */
window.decodeArray.portal = function (a: EntityArray, details?: PortalDetailLevel) {
  if (!a) {
    log.warn('Argument not specified');
    return;
  }

  if (a[0] !== 'p') {
    throw new Error('decodeArray.portal: not a portal');
  }

  details = details || 'anyknown';
  const expected = window.decodeArray.dataLen[details];
  if (expected.indexOf(a.length) === -1) {
    log.warn('Unexpected portal data length: ' + a.length + ' (' + details + ')');
  }

  const data: DecodedPortal = corePortalData(a);

  if (a.length >= SUMMARY_PORTAL_DATA_LENGTH) {
    extendDefined(data, summaryPortalData(a));
  }

  if (a.length >= DETAILED_PORTAL_DATA_LENGTH) {
    if (a[SUMMARY_PORTAL_DATA_LENGTH]) {
      extendDefined(data, detailsPortalData(a));
    } else if (details === 'detailed') {
      log.warn('Portal details missing');
    }
  }

  if (a.length >= EXTENDED_PORTAL_DATA_LENGTH || details === 'extended' || details === 'detailed') {
    extendDefined(data, extendedPortalData(a));
    if (data.history && data.history.captured && !data.history.visited) {
      log.warn('Inconsistent history data found in portal "' + data.title + '"');
    }
  }

  return data;
  // a function expression cannot declare overloads: the level of detail asked is the one expected
} as DecodeArray['portal'];

window.decodeArray.portalSummary = function (a: EntityArray) {
  // deprecated!!
  return window.decodeArray.portal(a, 'summary');
};

window.decodeArray.portalDetail = function (a: EntityArray) {
  // deprecated!!
  return window.decodeArray.portal(a, 'detailed');
};
