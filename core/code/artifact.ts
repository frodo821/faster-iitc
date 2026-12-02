/**
 * @file Provides functions related to Ingress artifacts, including setup, data request, and processing functions.
 * Added as part of the ingress #13magnus in november 2013, artifacts
 * are additional game elements overlayed on the intel map
 *
 * currently there are only jarvis-related entities
 * - `shards`: move between portals (along links) each hour. more than one can be at a portal.
 * - `targets`: specific portals - one per team.
 *
 * The artifact data includes details for the specific portals, so can be useful.
 * 2014-02-06: intel site updates hint at new 'amar artifacts', likely following the same system as above
 *
 * @namespace window.artifact
 */

import type { PortalSummaryData } from './entity_decode';

/** What is known of one type of artifact at a portal: whether it is a target (team unknown), and has shards. */
export interface ArtifactPortalTypeInfo {
  /** TEAM_NONE for a target portal, as the team is no longer known */
  target?: number;
  /** true when shards are at the portal; which ones is no longer known */
  fragments?: boolean;
}

/** The artifact data of a portal: by artifact type, and its decoded summary as `_data`. */
export type ArtifactPortalInfo = Record<string, ArtifactPortalTypeInfo> & { _data: PortalSummaryData };

/** A portal entity of the artifacts, as map data has them: [guid, timestamp, portal array]. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the portal array, straight from the server
export type ArtifactEntity = [guid: string, timestamp: number, ent: any[]];

/** A getArtifactPortals answer: the portal arrays by guid. */
interface ArtifactResponse {
  error?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- portal arrays, straight from the server
  result?: Record<string, any[]>;
}

/** The data of the mapDataEntityInject hook. */
interface EntityInjectData {
  callback(entities: ArtifactEntity[], details: string): void;
}

/** `window.artifact`: a function, for no use but to hold the artifact functions and data. */
export interface Artifact {
  (): void;
  REFRESH_JITTER: number;
  REFRESH_SUCCESS: number;
  REFRESH_FAILURE: number;
  idle: boolean;
  portalInfo: Record<string, ArtifactPortalInfo>;
  artifactTypes: Record<string, object>;
  entities: ArtifactEntity[];
  _layer: L.LayerGroup;
  setup(): void;
  requestData(): void;
  idleResume(): void;
  handleSuccess(data: ArtifactResponse): void;
  handleFailure(): void;
  processData(data: ArtifactResponse): void;
  clearData(): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- portal arrays, straight from the server
  processResult(portals: Record<string, any[]>): void;
  getArtifactTypes(): string[];
  isArtifact(type: string): boolean;
  getArtifactEntities(): ArtifactEntity[];
  entityInject(data: EntityInjectData): void;
  getInterestingPortals(): string[];
  isInterestingPortal(guid: string): boolean;
  getPortalData(guid: string, artifactId: string): ArtifactPortalTypeInfo | undefined;
  updateLayer(): void;
  showArtifactList(): void;
}

declare global {
  interface Window {
    artifact: Artifact;
  }
}

window.artifact = function () {} as Artifact;

/**
 * Sets up artifact data fetching, layer creation, and UI elements.
 * @function window.artifact.setup
 */
window.artifact.setup = function () {
  window.artifact.REFRESH_JITTER = 2 * 60; // 2 minute random period so not all users refresh at once
  window.artifact.REFRESH_SUCCESS = 60 * 60; // 60 minutes on success
  window.artifact.REFRESH_FAILURE = 2 * 60; // 2 minute retry on failure

  window.artifact.idle = false;
  window.artifact.clearData();

  window.addResumeFunction(window.artifact.idleResume);

  // move the initial data request onto a very short timer. prevents thrown exceptions causing IITC boot failures
  setTimeout(window.artifact.requestData, 1);

  window.artifact._layer = new L.LayerGroup();
  window.layerChooser.addOverlay(window.artifact._layer, 'Artifacts');

  IITC.toolbox.addButton({
    id: 'artifacts-toolbox-link',
    label: 'Artifacts',
    title: 'Show artifact portal list',
    action: window.artifact.showArtifactList,
  });

  window.addHook('mapDataEntityInject', window.artifact.entityInject);
};

/**
 * Requests artifact data from the server. If the map is in idle mode, sets a flag instead of sending a request.
 * @function window.artifact.requestData
 */
window.artifact.requestData = function () {
  if (window.isIdle()) {
    window.artifact.idle = true;
  } else {
    window.postAjax('getArtifactPortals', {}, window.artifact.handleSuccess, window.artifact.handleFailure);
  }
};

/**
 * Resumes artifact data requests when coming out of idle mode.
 * @function window.artifact.idleResume
 */
window.artifact.idleResume = function () {
  if (window.artifact.idle) {
    window.artifact.idle = false;
    window.artifact.requestData();
  }
};

/**
 * Handles successful artifact data response from the server.
 * @function window.artifact.handleSuccess
 * @param {Object} data - Artifact data received from the server.
 */
window.artifact.handleSuccess = function (data: ArtifactResponse) {
  window.artifact.processData(data);

  // start the next refresh at a multiple of REFRESH_SUCCESS seconds, plus a random REFRESH_JITTER amount to prevent excessive server hits at one time
  const now = Date.now();
  const nextTime =
    Math.ceil(now / (window.artifact.REFRESH_SUCCESS * 1000)) * (window.artifact.REFRESH_SUCCESS * 1000) +
    Math.floor(Math.random() * window.artifact.REFRESH_JITTER * 1000);

  setTimeout(window.artifact.requestData, nextTime - now);
};

/**
 * Handles failure in artifact data request. Schedules a new request after a short delay.
 * @function window.artifact.handleFailure
 */
window.artifact.handleFailure = function () {
  setTimeout(window.artifact.requestData, window.artifact.REFRESH_FAILURE * 1000);
};

/**
 * Processes artifact data. Clears previous data, processes new results, runs hooks, and updates the artifact layer.
 * @function window.artifact.processData
 * @param {Object} data - Artifact data to process.
 */
window.artifact.processData = function (data: ArtifactResponse) {
  if (data.error || !data.result) {
    log.warn('Failed to find result in getArtifactPortals response');
    return;
  }

  const oldArtifacts = window.artifact.entities;
  window.artifact.clearData();

  window.artifact.processResult(data.result);
  window.runHooks('artifactsUpdated', { old: oldArtifacts, new: window.artifact.entities });

  // redraw the artifact layer
  window.artifact.updateLayer();
};

/**
 * Clears all stored artifact data.
 * @function window.artifact.clearData
 */
window.artifact.clearData = function () {
  window.artifact.portalInfo = {};
  window.artifact.artifactTypes = {};

  window.artifact.entities = [];
};

/**
 * Processes the results from artifact portal data. Extracts and stores portal data for each artifact type.
 * @function window.artifact.processResult
 * @param {Object} portals - The artifact portal data.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- portal arrays, straight from the server
window.artifact.processResult = function (portals: Record<string, any[]>) {
  // portals is an object, keyed from the portal GUID, containing the portal entity array

  for (const guid in portals) {
    const ent = portals[guid];
    const data: PortalSummaryData = window.decodeArray.portal(ent, 'summary');

    if (!data.artifactBrief) {
      // 2/12/2017 - Shard removed from a portal leaves it in artifact results but has no artifactBrief
      continue;
    }

    // we no longer know the faction for the target portals, and we don't know which fragment numbers are at the portals
    // all we know, from the portal summary data, for each type of artifact, is that each artifact portal is
    // - a target portal or not - no idea for which faction
    // - has one (or more) fragments, or not

    if (!window.artifact.portalInfo[guid]) window.artifact.portalInfo[guid] = {} as ArtifactPortalInfo;

    // store the decoded data - needed for lat/lng for layer markers
    window.artifact.portalInfo[guid]._data = data;

    for (const type in data.artifactBrief.target) {
      if (!window.artifact.artifactTypes[type]) window.artifact.artifactTypes[type] = {};

      if (!window.artifact.portalInfo[guid][type]) window.artifact.portalInfo[guid][type] = {};

      window.artifact.portalInfo[guid][type].target = window.TEAM_NONE; // as we no longer know the team...
    }

    for (const type in data.artifactBrief.fragment) {
      if (!window.artifact.artifactTypes[type]) window.artifact.artifactTypes[type] = {};

      if (!window.artifact.portalInfo[guid][type]) window.artifact.portalInfo[guid][type] = {};

      window.artifact.portalInfo[guid][type].fragments = true; // as we no longer have a list of the fragments there
    }

    // let's pre-generate the entities needed to render the map - array of [guid, timestamp, ent_array]
    window.artifact.entities.push([guid, data.timestamp, ent]);
  }
};

/**
 * Returns the types of artifacts currently known.
 * @function window.artifact.getArtifactTypes
 * @returns {Array} An array of artifact type strings.
 */
window.artifact.getArtifactTypes = function () {
  return Object.keys(window.artifact.artifactTypes);
};

/**
 * Determines if a given type is a knowable artifact.
 * @function window.artifact.isArtifact
 * @param {string} type - The type to check.
 * @returns {boolean} True if the type is an artifact, false otherwise.
 */
window.artifact.isArtifact = function (type: string) {
  return type in window.artifact.artifactTypes;
};

/**
 * Used to render portals that would otherwise be below the visible level.
 * @function window.artifact.getArtifactEntities
 * @returns {Array} array of Portal entities with shards or shard targets
 *
 * unused by IITC
 */
window.artifact.getArtifactEntities = function () {
  return window.artifact.entities;
};

/**
 * Inject artifact portals into render process
 * @param {Object} data
 */
window.artifact.entityInject = function (data: EntityInjectData) {
  data.callback(window.artifact.entities, 'summary');
};

/**
 * Gets the portals that are relevant to the artifacts.
 * @function window.artifact.getInterestingPortals
 * @returns {Array} An array of portal GUIDs.
 */
window.artifact.getInterestingPortals = function () {
  return Object.keys(window.artifact.portalInfo);
};

/**
 * Quickly checks if a portal is relevant to any type of artifacts.
 * @function window.artifact.isInterestingPortal
 * @param {string} guid - The GUID of the portal to check.
 * @returns {boolean} True if the portal is involved in artifacts, false otherwise.
 */
window.artifact.isInterestingPortal = function (guid: string) {
  return guid in window.artifact.portalInfo;
};

/**
 * Retrieves the artifact data for a specified artifact id (e.g. 'jarvis'), if available.
 * @function window.artifact.getPortalData
 * @param {string} guid - The GUID of the portal.
 * @param {string} artifactId - The ID of the artifact type.
 * @returns {Object|false} Artifact data for the specified portal and type, or undefined if not available.
 *
 * unused by IITC
 */
window.artifact.getPortalData = function (guid: string, artifactId: string) {
  return window.artifact.portalInfo[guid] && window.artifact.portalInfo[guid][artifactId];
};

/**
 * Updates the artifact layer on the map based on the current artifact data.
 * @function window.artifact.updateLayer
 */
window.artifact.updateLayer = function () {
  window.artifact._layer.clearLayers();

  for (const guid in window.artifact.portalInfo) {
    const data = window.artifact.portalInfo[guid];
    const latlng = new L.LatLng(data._data.latE6 / 1e6, data._data.lngE6 / 1e6);

    // the types, and _data, which is neither a target nor has fragments
    for (const type in data) {
      // we'll construct the URL form the type - stock seems to do that now

      let iconUrl, iconSize, opacity;
      if (data[type].target !== undefined) {
        // target portal
        iconUrl = '//commondatastorage.googleapis.com/ingress.com/img/map_icons/marker_images/' + type + '_shard_target.png';
        iconSize = 100 / 2;
        opacity = 1.0;

        const icon = new L.Icon({
          iconUrl: iconUrl,
          iconSize: [iconSize, iconSize],
          iconAnchor: [iconSize / 2, iconSize / 2],
        });

        const marker = new L.Marker(latlng, { icon: icon, interactive: false, keyboard: false, opacity: opacity });

        window.artifact._layer.addLayer(marker);
      } else if (data[type].fragments) {
        // fragment(s) at portal

        iconUrl = '//commondatastorage.googleapis.com/ingress.com/img/map_icons/marker_images/' + type + '_shard.png';
        iconSize = 60 / 2;
        opacity = 0.6;

        const icon = new L.Icon({
          iconUrl: iconUrl,
          iconSize: [iconSize, iconSize],
          iconAnchor: [iconSize / 2, iconSize / 2],
        });

        const marker = new L.Marker(latlng, { icon: icon, interactive: false, keyboard: false, opacity: opacity });

        window.artifact._layer.addLayer(marker);
      }
    }
  }
};

/**
 * Displays a dialog listing all portals involved with artifacts, organized by artifact types.
 * @function window.artifact.showArtifactList
 */
window.artifact.showArtifactList = function () {
  let html = '';

  if (Object.keys(window.artifact.artifactTypes).length === 0) {
    html += '<i>No artifacts at this time</i>';
  }

  let first = true;
  for (const type in window.artifact.artifactTypes) {
    // no nice way to convert the Niantic internal name into the correct display name
    // (we do get the description string once a portal with that shard type is selected - could cache that somewhere?)
    const name = type.capitalize() + ' shards';

    if (!first) html += '<hr>';
    first = false;
    html += '<div><b>' + name + '</b></div>';

    html += '<table class="artifact artifact-' + type + '">';
    html += '<tr><th>Portal</th><th>Details</th></tr>';

    const tableRows: Array<[string, string]> = [];

    for (const guid in window.artifact.portalInfo) {
      const data = window.artifact.portalInfo[guid];
      if (type in data) {
        // this portal has data for this artifact type - add it to the table

        const onclick = "IITC.portal.zoomToAndShow('" + guid + "',[" + data._data.latE6 / 1e6 + ',' + data._data.lngE6 / 1e6 + '])';
        let row = '<tr><td class="portal"><a onclick="' + onclick + '">' + window.escapeHtmlSpecialChars(data._data.title) + '</a></td>';

        row += '<td class="info">';

        if (data[type].target !== undefined) {
          if (data[type].target === window.TEAM_NONE) {
            row += '<span class="target">Target Portal</span> ';
          } else {
            row += `<span class="target ${window.TEAM_TO_CSS[data[type].target]}">${
              data[type].target === window.TEAM_RES ? 'Resistance' : 'Enlightened'
            } target</span> `;
          }
        }

        if (data[type].fragments) {
          if (data[type].target !== undefined) {
            row += '<br>';
          }
          const fragmentName = 'shard';
          // row += '<span class="fragments'+(data[type].target?' '+TEAM_TO_CSS[data[type].target]:'')+'">'+fragmentName+': #'+data[type].fragments.join(', #')+'</span> ';
          row += '<span class="fragments' + (data[type].target ? ' ' + window.TEAM_TO_CSS[data[type].target] : '') + '">' + fragmentName + ': yes</span> ';
        }

        row += '</td></tr>';

        // sort by target portals first, then by portal GUID
        const sortVal = (data[type].target !== undefined ? 'A' : 'Z') + guid;

        tableRows.push([sortVal, row]);
      }
    }

    // check for no rows, and add a note to the table instead
    if (tableRows.length === 0) {
      html += '<tr><td colspan="2"><i>No portals at this time</i></td></tr>';
    }

    // sort the rows
    tableRows.sort(function (a, b) {
      if (a[0] === b[0]) return 0;
      else if (a[0] < b[0]) return -1;
      else return 1;
    });

    // and add them to the table
    html += tableRows
      .map(function (a) {
        return a[1];
      })
      .join('');

    html += '</table>';
  }

  // In Summer 2015, Niantic changed the data format for artifact portals. We no longer know:
  // - Which team each target portal is for - only that it is a target
  // - Which shards are at each portal, just that it has one or more shards
  // You can select a portal and the detailed data contains the list of shard numbers, but there's still no
  // more information on targets

  window.dialog({
    title: 'Artifacts',
    id: 'iitc-artifacts',
    html: html,
    width: 400,
    position: { my: 'right center', at: 'center-60 center', of: window, collision: 'fit' },
  });
};
