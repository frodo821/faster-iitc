/**
 * @file This file contains functions that are not use by IITC itself
 * and won't most likely not receive any updated
 * @module _deprecated
 */

import type { PortalResonator } from './entity_decode';

/** The AP of the actions on a portal, as portalApGainMaths estimates them. */
export interface PortalApGain {
  friendlyAp: number;
  enemyAp: number;
  destroyAp: number;
  destroyResoAp: number;
  captureAp: number;
}

/** What potentialPortalLevel reads of the details of a portal. */
interface PotentialLevelDetails {
  team: string;
  resonators: Array<(PortalResonator & { level: number }) | null>;
}

declare global {
  interface Window {
    portalApGainMaths(resCount: number, linkCount: number, fieldCount: number): PortalApGain;
    getPortalApGain(guid: string): PortalApGain | undefined;
    potentialPortalLevel(d: PotentialLevelDetails): number;
    findPortalLatLng(guid: string): L.LatLng | undefined;
    /** replaced by the app, where it copies the text */
    androidCopy(text?: string): boolean;
    getTeam(details: { team: string }): number;
    renderUpdateStatus(): void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the data of the portalSelected hook, as the status bar takes it
    smartphoneInfo(selectedPortalData: any): void;
    /** accessors of CSS variables, in pixels */
    HIDDEN_SCROLLBAR_ASSUMED_WIDTH: number;
    SIDEBAR_WIDTH: number;
    CHAT_SHRINKED: number;
    /** null until set, undefined once used */
    urlPortal: string | null | undefined;
    urlPortalLL: L.LatLng | null | undefined;
    pushPortalGuidPositionCache(guid?: string, latE6?: number, lngE6?: number): void;
    setupStyles(): void;
    saveFile(data: string, filename?: string, dataType?: string): void;
    aboutIITC(): void;
  }
}

/**
 * Calculates the potential AP gain for capturing or destroying a portal, based on the number of resonators,
 * links, and fields. It does not account for AP gained from resonator upgrades or mod deployment.
 *
 * @deprecated
 * @function portalApGainMaths
 * @param {number} resCount - The number of resonators on the portal.
 * @param {number} linkCount - The number of links connected to the portal.
 * @param {number} fieldCount - The number of fields using the portal as a vertex.
 * @returns {Object} An object containing detailed AP gain values for various actions such as deploying resonators,
 *                   destroying resonators, creating fields, destroying links, capturing the portal, and total
 *                   AP for destroying and capturing.
 */
window.portalApGainMaths = function (resCount: number, linkCount: number, fieldCount: number) {
  let deployAp = (8 - resCount) * window.DEPLOY_RESONATOR;
  if (resCount === 0) deployAp += window.CAPTURE_PORTAL;
  if (resCount !== 8) deployAp += window.COMPLETION_BONUS;
  // there could also be AP for upgrading existing resonators, and for deploying mods - but we don't have data for that
  const friendlyAp = deployAp;

  const destroyResoAp = resCount * window.DESTROY_RESONATOR;
  const destroyLinkAp = linkCount * window.DESTROY_LINK;
  const destroyFieldAp = fieldCount * window.DESTROY_FIELD;
  const captureAp = window.CAPTURE_PORTAL + 8 * window.DEPLOY_RESONATOR + window.COMPLETION_BONUS;
  const destroyAp = destroyResoAp + destroyLinkAp + destroyFieldAp;
  const enemyAp = destroyAp + captureAp;

  return {
    friendlyAp: friendlyAp,
    enemyAp: enemyAp,
    destroyAp: destroyAp,
    destroyResoAp: destroyResoAp,
    captureAp: captureAp,
  };
};

/**
 * Estimates the AP gain from a portal, based only on summary data from portals, links, and fields.
 * Not entirely accurate - but available for all portals on the screen
 *
 * @deprecated
 * @function getPortalApGain
 * @param {string} guid - The GUID of the portal.
 * @returns {Object|undefined} An object containing various AP gain values, or undefined if the portal is not found.
 */
window.getPortalApGain = function (guid: string) {
  const p = window.portals[guid];
  if (p) {
    const data = p.options.data;

    const linkCount = IITC.portal.getLinksCount(guid);
    const fieldCount = IITC.portal.getFieldsCount(guid);

    const result = window.portalApGainMaths(data.resCount as number, linkCount, fieldCount);
    return result;
  }

  return undefined;
};

/**
 * Calculates the potential level a player can upgrade a portal to.
 *
 * @deprecated
 * @function potentialPortalLevel
 * @param {Object} d - The portal detail object containing resonator and ownership information.
 * @returns {number} The potential level to which the player can upgrade the portal.
 */
window.potentialPortalLevel = function (d: PotentialLevelDetails) {
  const current_level = IITC.portal.getLevel(d);
  let potential_level = current_level;

  if (window.PLAYER.team === d.team) {
    const resonators_on_portal = d.resonators;
    const resonator_levels: number[] = [];

    // figure out how many of each of these resonators can be placed by the player
    const player_resontators: number[] = [];
    for (let i = 1; i <= window.MAX_PORTAL_LEVEL; i++) {
      player_resontators[i] = i > window.PLAYER.level ? 0 : window.MAX_RESO_PER_PLAYER[i];
    }
    // jQuery.each as before: it also goes through the values of an object, and through nothing at all
    $.each(resonators_on_portal, function (ind, reso) {
      if (reso !== null && reso.owner === window.PLAYER.nickname) {
        player_resontators[reso.level]--;
      }
      resonator_levels.push(reso === null ? 0 : reso.level);
    });

    resonator_levels.sort(function (a, b) {
      return a - b;
    });

    // Max out portal
    let install_index = 0;
    for (let j = window.MAX_PORTAL_LEVEL; j >= 1; j--) {
      for (let install = player_resontators[j]; install > 0; install--) {
        if (resonator_levels[install_index] < j) {
          resonator_levels[install_index] = j;
          install_index++;
        }
      }
    }

    potential_level =
      resonator_levels.reduce(function (a, b) {
        return a + b;
      }) / 8;
  }
  return potential_level;
};

/**
 * Finds the latitude and longitude for a portal using all available data sources.
 * This includes the list of portals, cached portal details, and information from links and fields.
 *
 * @deprecated
 * @function findPortalLatLng
 * @param {string} guid - The GUID of the portal.
 * @returns {L.LatLng|undefined} The LatLng location of the portal, or undefined if not found.
 */
window.findPortalLatLng = function (guid: string) {
  if (window.portals[guid]) {
    return window.portals[guid].getLatLng();
  }

  // not found in portals - try the cached (and possibly stale) details - good enough for location
  const details = IITC.portal.details.get(guid);
  if (details) {
    return new L.LatLng(details.latE6 / 1e6, details.lngE6 / 1e6);
  }

  // now try searching through fields
  for (const fguid in window.fields) {
    const f = window.fields[fguid].options.data;

    for (const i in f.points) {
      if (f.points[i].guid === guid) {
        return new L.LatLng(f.points[i].latE6 / 1e6, f.points[i].lngE6 / 1e6);
      }
    }
  }

  // and finally search through links
  for (const lguid in window.links) {
    const l = window.links[lguid].options.data;
    if (l.oGuid === guid) {
      return new L.LatLng(l.oLatE6 / 1e6, l.oLngE6 / 1e6);
    }
    if (l.dGuid === guid) {
      return new L.LatLng(l.dLatE6 / 1e6, l.dLngE6 / 1e6);
    }
  }

  // no luck finding portal lat/lng
  return undefined;
};

// to be ovewritten in app.js
/**
 * Finds the latitude and longitude for a portal using all available data sources.
 * This includes the list of portals, cached portal details, and information from links and fields.
 *
 * @deprecated
 * @function androidCopy
 */
window.androidCopy = function () {
  return true; // i.e. execute other actions
};

/**
 * Given the entity detail data, returns the team the entity belongs to.
 * Uses TEAM_* enum values.
 *
 * @deprecated
 * @function getTeam
 * @param {Object} details - The details hash of an entity.
 * @returns {number} The team ID the entity belongs to.
 */
window.getTeam = function (details: { team: string }) {
  return IITC.utils.getTeamId(details.team);
};

/**
 * Renders the status bar. This function updates the status bar with information about the current
 * zoom level (portal levels and link lengths), map data loading progress, and any pending requests or failed requests.
 * It schedules the update to the next event loop to improve performance and ensure smoother rendering.
 *
 * @deprecated
 * @function renderUpdateStatus
 */
window.renderUpdateStatus = function () {
  return IITC.statusbar.map.update();
};

/**
 * Updates the mobile information bar with portal details when a portal is selected.
 * This function is hooked to the 'portalSelected' event and is specific to the smartphone layout.
 *
 * @deprecated
 * @function smartphoneInfo
 * @param {Object} selectedPortalData - The object containing details about the selected portal.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the data of the portalSelected hook, as the status bar takes it
window.smartphoneInfo = function (selectedPortalData: any) {
  return IITC.statusbar.portal.update(selectedPortalData);
};

/**
 * How much space to leave for scrollbars, in pixels, default 20.
 * @type {number}
 * @memberof config_options
 * @deprecated Use CSS variable `--hidden-scrollbar-width` instead
 */
Object.defineProperty(window, 'HIDDEN_SCROLLBAR_ASSUMED_WIDTH', {
  get: function () {
    return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--hidden-scrollbar-width'), 10);
  },
  set: function (value: number) {
    document.documentElement.style.setProperty('--hidden-scrollbar-width', value + 'px');
  },
  configurable: true,
});

/**
 * How wide should the sidebar be, in pixels, default 300.
 * @type {number}
 * @memberof config_options
 * @deprecated Use CSS variable `--sidebar-width` instead
 */
Object.defineProperty(window, 'SIDEBAR_WIDTH', {
  get: function () {
    return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'), 10);
  },
  set: function (value: number) {
    document.documentElement.style.setProperty('--sidebar-width', value + 'px');
  },
  configurable: true,
});

/**
 * Controls height of chat when chat is collapsed, in pixels, default 60.
 * @type {number}
 * @memberof config_options
 * @deprecated Use CSS variable `--chat-shrinked` instead
 */
Object.defineProperty(window, 'CHAT_SHRINKED', {
  get: function () {
    return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat-shrinked'), 10);
  },
  set: function (value: number) {
    document.documentElement.style.setProperty('--chat-shrinked', value + 'px');
  },
  configurable: true,
});

/**
 * Portal GUID if the original URL had it.
 * @type {string|null}
 * @memberof storage_variables
 * @deprecated use IITC.portal.selectWhenLoadedByLatLng(latLng: L.LatLng);
 */
window.urlPortal = null;

/**
 * Portal lng/lat if the orignial URL had it.
 * @type {object|null}
 * @memberof storage_variables
 * @deprecated use IITC.portal.selectWhenLoadedByGuid(guid: PortalGUID);
 */
window.urlPortalLL = null;

/**
 * Pushes a portal GUID and its position into a cache.
 *
 * @function
 * @name pushPortalGuidPositionCache
 * @param {string} guid - The GUID of the portal.
 * @param {number} latE6 - The latitude in E6 format.
 * @param {number} lngE6 - The longitude in E6 format.
 *
 * @deprecated GUIDs are no longer cached.
 */
window.pushPortalGuidPositionCache = function () {};

/**
 * Appends IITC's custom CSS styles to the `<head>` element.
 * Still called from `setupSidebar`, but it has no styles of its own left:
 * the layout it once computed in JS became CSS custom properties, and the last rules
 * styled `#largepreview`, an element gone since the portal image moved into a dialog.
 *
 * The empty array and its `join` are load-bearing: plugins inject rules by rewriting this
 * function around the array literal.
 *
 * @deprecated inject a `<style>` element directly instead of patching this function.
 */
window.setupStyles = function () {
  const styles = ([] as string[]).join('\n');
  if (!styles) return;

  document.head.insertAdjacentHTML('beforeend', '<style>' + styles + '</style>');
};

/**
 * Saves data to a file with the given filename
 *
 * @deprecated use {@link IITC.utils.exportFile} instead
 * @function saveFile
 * @param {string|BlobPart|BlobPart[]} data - The data to be saved; the app takes only strings
 * @param {string} [filename] - The name of the file to save
 * @param {string} [dataType] - The MIME type of the file, used to filter file types in the app
 */
window.saveFile = (data: string, filename?: string, dataType?: string) => IITC.utils.exportFile(data, filename, dataType);

/**
 * Opens the options window on the 'About IITC' page
 *
 * @deprecated use `IITC.options.open('about')` instead
 * @function aboutIITC
 */
window.aboutIITC = () => IITC.options.open('about');
