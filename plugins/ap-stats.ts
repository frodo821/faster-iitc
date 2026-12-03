// @author         Hollow011
// @name           Available AP statistics
// @category       Info
// @version        0.4.7
// @description    Displays the per-team AP gains available in the current view.

import type { FieldLayer, LinkLayer } from '../core/code/map_renderer';
import type { PortalMarker } from '../core/code/portal_marker';

interface TeamAp {
  AP: number;
  destroyPortals: number;
  capturePortals: number;
  finishPortals: number;
  destroyLinks: number;
  destroyFields: number;
  reclaimPortals: number;
}

interface CompAPStats {
  (): void;
  timer?: ReturnType<typeof setTimeout>;
  setupCallback(): void;
  mapDataRefreshEnd(): void;
  requestFinished(): void;
  updateNoPortals(hasFinished?: boolean): void;
  update(hasFinished: boolean): void;
  compAPStats(): { res: TeamAp; enl: TeamAp };
}

declare global {
  interface IITCPlugins {
    compAPStats: CompAPStats;
  }
}

const changelog = [
  {
    version: '0.4.7',
    changes: ['Refactoring: use IITC.map API instead of legacy globals'],
  },
  {
    version: '0.4.6',
    changes: ['Take Machina into account'],
  },
  {
    version: '0.4.5',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.4.4',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.4.3',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.compAPStats = function () {} as CompAPStats;

window.plugin.compAPStats.setupCallback = function () {
  // add a new div to the bottom of the sidebar and style it
  const display = document.createElement('div');
  display.id = 'available_ap_display';
  Object.assign(display.style, { color: '#ffce00', fontSize: '90%', padding: '4px 2px' });
  document.getElementById('sidebar')?.append(display);

  // do an initial calc for sidebar sizing purposes
  window.plugin.compAPStats.update(false);

  // make the value update when the map data updates
  window.addHook('mapDataRefreshEnd', window.plugin.compAPStats.mapDataRefreshEnd);
  window.addHook('requestFinished', window.plugin.compAPStats.requestFinished);
};

window.plugin.compAPStats.mapDataRefreshEnd = function () {
  if (window.plugin.compAPStats.timer) {
    clearTimeout(window.plugin.compAPStats.timer);
    window.plugin.compAPStats.timer = undefined;
  }

  window.plugin.compAPStats.update(true);
};

window.plugin.compAPStats.requestFinished = function () {
  // process on a short delay, so if multiple requests finish in a short time we only calculate once
  if (window.plugin.compAPStats.timer === undefined) {
    window.plugin.compAPStats.timer = setTimeout(function () {
      window.plugin.compAPStats.timer = undefined;
      window.plugin.compAPStats.update(false);
    }, 0.75 * 1000);
  }
};

window.plugin.compAPStats.updateNoPortals = function () {
  const display = document.getElementById('available_ap_display');
  if (display) display.innerHTML = 'Available AP in this area: <div style="color:red">Zoom closer to get all portals loaded.<div>';
};

window.plugin.compAPStats.update = function (hasFinished: boolean) {
  if (!IITC.map.tiles.getDataZoomParameters().hasPortals) {
    window.plugin.compAPStats.updateNoPortals(hasFinished);
    return;
  }

  const result = window.plugin.compAPStats.compAPStats();
  const loading = hasFinished ? '' : 'Loading...';

  const formatRow = function (team: string, data: TeamAp) {
    const title =
      `Destroy and capture ${data.destroyPortals} portals\n` +
      `Destroy ${data.destroyLinks} links and ${data.destroyFields} fields\n` +
      `Capture ${data.capturePortals} neutral portals, complete ${data.finishPortals} portals\n` +
      `Reclaim ${data.reclaimPortals} machina portals\n` +
      `(unknown additional AP for links/fields)`;
    return `<tr><td>${team}</td><td style="text-align:right" data-popover="${title}">${window.digits(data.AP)}</td></tr>`;
  };

  const display = document.getElementById('available_ap_display');
  if (display) {
    display.innerHTML = `Available AP in this area: ${loading}<table>${formatRow('Enlightened', result.enl)}${formatRow('Resistance', result.res)}</table>`;
  }
};

window.plugin.compAPStats.compAPStats = function () {
  const result = {
    res: { AP: 0, destroyPortals: 0, capturePortals: 0, finishPortals: 0, destroyLinks: 0, destroyFields: 0, reclaimPortals: 0 },
    enl: { AP: 0, destroyPortals: 0, capturePortals: 0, finishPortals: 0, destroyLinks: 0, destroyFields: 0, reclaimPortals: 0 },
  };

  const displayBounds = window.map.getBounds();

  // AP to fully deploy a neutral portal
  const PORTAL_FULL_DEPLOY_AP = window.CAPTURE_PORTAL + 8 * window.DEPLOY_RESONATOR + window.COMPLETION_BONUS;

  // Grab every portal in the viewable area and compute individual AP stats
  // (fields and links are counted separately below)
  for (const ind in window.portals) {
    const portal: PortalMarker = window.portals[ind];
    const data = portal.options.data;

    // eliminate offscreen portals
    if (!displayBounds.contains(portal.getLatLng())) continue;

    // AP to complete a portal - assuming it's already captured (so no CAPTURE_PORTAL)
    let completePortalAp = 0;
    const resCount = data.resCount;
    if (resCount !== undefined && resCount < 8) {
      completePortalAp = (8 - resCount) * window.DEPLOY_RESONATOR + window.COMPLETION_BONUS;
    }

    // AP to destroy this portal
    const destroyAp = (data.resCount || 0) * window.DESTROY_RESONATOR;
    if (portal.options.team === window.TEAM_ENL) {
      result.res.AP += destroyAp + PORTAL_FULL_DEPLOY_AP;
      result.res.destroyPortals++;
      if (completePortalAp) {
        result.enl.AP += completePortalAp;
        result.enl.finishPortals++;
      }
    } else if (portal.options.team === window.TEAM_RES) {
      result.enl.AP += destroyAp + PORTAL_FULL_DEPLOY_AP;
      result.enl.destroyPortals++;
      if (completePortalAp) {
        result.res.AP += completePortalAp;
        result.res.finishPortals++;
      }
    } else if (portal.options.team === window.TEAM_MAC) {
      // it's a machina portal, destroy AP for both teams.
      result.enl.AP += destroyAp + PORTAL_FULL_DEPLOY_AP + window.RECLAIM_PORTAL_FROM_MACHINA;
      result.res.AP += destroyAp + PORTAL_FULL_DEPLOY_AP + window.RECLAIM_PORTAL_FROM_MACHINA;

      result.enl.destroyPortals++;
      result.res.destroyPortals++;

      result.enl.reclaimPortals++;
      result.res.reclaimPortals++;
    } else {
      // it's a neutral portal, potential for both teams. by definition no fields or edges
      result.enl.AP += PORTAL_FULL_DEPLOY_AP;
      result.res.AP += PORTAL_FULL_DEPLOY_AP;

      result.enl.capturePortals++;
      result.res.capturePortals++;
    }
  }

  // now every link that starts/ends at a point on screen
  for (const guid in window.links) {
    const link: LinkLayer = window.links[guid];
    // only consider links that start/end on-screen
    const points = link.getLatLngs() as L.LatLng[];
    if (displayBounds.contains(points[0]) || displayBounds.contains(points[1])) {
      if (link.options.team !== window.TEAM_RES) {
        // res gets points if the link is not their own team.
        // this will match if link team is ENL or MAC
        result.res.AP += window.DESTROY_LINK;
        result.res.destroyLinks++;
      }
      if (link.options.team !== window.TEAM_ENL) {
        // enl gets points if the link is not their own team.
        // this will match if link team is RES or MAC
        result.enl.AP += window.DESTROY_LINK;
        result.enl.destroyLinks++;
      }
    }
  }

  // and now all fields that have a vertex on screen
  for (const guid in window.fields) {
    const field: FieldLayer = window.fields[guid];
    // only consider fields with at least one vertex on screen; geodesic polygons give their corners flat
    const points = field.getLatLngs() as L.LatLng[];
    if (displayBounds.contains(points[0]) || displayBounds.contains(points[1]) || displayBounds.contains(points[2])) {
      // Although there were no reports about machina fields yet, we'll stick to the same new logic as for links.
      // If at some day machina dares to build fields, this will then work, too.
      if (field.options.team !== window.TEAM_RES) {
        result.res.AP += window.DESTROY_FIELD;
        result.res.destroyFields++;
      }
      if (field.options.team !== window.TEAM_ENL) {
        result.enl.AP += window.DESTROY_FIELD;
        result.enl.destroyFields++;
      }
    }
  }

  return result;
};

const setup = function () {
  window.plugin.compAPStats.setupCallback();
};
