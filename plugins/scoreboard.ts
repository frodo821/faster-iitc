// @author         Costaspap
// @name           Localized scoreboard
// @version        0.4.2
// @category       Info
// @description    Display a scoreboard about all visible portals with statistics about both teams,like average portal level,link & field counts etc.

import type { FieldLayer, LinkLayer } from '../core/code/map_renderer';
import type { PortalMarker } from '../core/code/portal_marker';

/** The counts of a team, numbers as counted, then the text shown for them. */
interface TeamScore {
  placeHolders: number;
  total: number | string;
  level8: number | string;
  levels: number | string;
  maxLevel: number | string;
  health: number | string;
}

interface TeamCounts {
  enl: number;
  res: number;
  mac: number;
}

// the plugin keeps nothing there; the namespace is for others to find
type Scoreboard = Record<string, unknown>;

declare global {
  interface IITCPlugins {
    scoreboard: Scoreboard;
  }
}

const changelog = [
  {
    version: '0.4.2',
    changes: ['Use a Material Symbols icon for the mobile pane'],
  },
  {
    version: '0.4.1',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.4.0',
    changes: ['Includes information on Machina', 'Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.3.4',
    changes: ['IITC.toolbox API is used to create plugin buttons'],
  },
  {
    version: '0.3.3',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// A plug in by Costaspap and harisbitsakou

// use own namespace for plugin
const scoreboard: Scoreboard = {};
window.plugin.scoreboard = scoreboard;

function getPortalsInfo(portals: PortalMarker[], bounds: L.LatLngBounds) {
  function init(): TeamScore {
    return {
      placeHolders: 0,
      total: 0,
      level8: 0,
      levels: 0,
      maxLevel: 0,
      health: 0,
    };
  }
  const score = window.TEAM_NAMES.map(() => init());
  portals = portals.filter(function (portal) {
    // only consider portals in view
    return bounds.contains(portal.getLatLng());
  });
  portals.forEach(function (portal) {
    const info = portal.options;
    const teamN = info.team;
    const team = score[teamN];
    if (!info.data.title) {
      team.placeHolders++;
      return;
    }
    // numbers until they are shown
    (team.health as number) += info.data.health!;
    (team.levels as number) += info.level;
    if (info.level === 8) {
      (team.level8 as number)++;
    }
    team.maxLevel = Math.max(team.maxLevel as number, info.level);
    (team.total as number)++;
  });

  if (portals.length) {
    [window.TEAM_RES, window.TEAM_ENL, window.TEAM_MAC].forEach(function (teamN) {
      const team = score[teamN];
      team.health = team.total ? ((team.health as number) / (team.total as number)).toFixed(1) + '%' : '-';
      team.levels = team.total ? ((team.levels as number) / (team.total as number)).toFixed(1) : '-';
      team.level8 = team.level8 || '-';
      team.maxLevel = team.maxLevel || '-';
      team.total = team.placeHolders ? team.total + ' + ' + team.placeHolders : team.total;
    });
    return {
      enl: score[window.TEAM_ENL],
      res: score[window.TEAM_RES],
      mac: score[window.TEAM_MAC],
    };
  }
}

function getEntitiesCount(entities: (LinkLayer | FieldLayer)[], bounds: L.LatLngBounds): TeamCounts {
  // only consider entities that start/end on-screen
  // todo: consider entities that have intersections with map bounds
  const total = entities.filter(function (ent) {
    return (ent.getLatLngs() as L.LatLng[]).some(function (point) {
      return bounds.contains(point);
    });
  });

  const counts = total.reduce((n: number[], l) => {
    n[l.options.team] = (n[l.options.team] || 0) + 1;
    return n;
  }, []);
  return {
    enl: counts[window.TEAM_ENL] || 0,
    res: counts[window.TEAM_RES] || 0,
    mac: counts[window.TEAM_MAC] || 0,
  };
}

function makeTable(portals: { enl: TeamScore; res: TeamScore; mac: TeamScore }, linksCount: TeamCounts, fieldsCount: TeamCounts) {
  let html = '';
  html +=
    '<table>' +
    '<colgroup><col><col class="enl"><col class="res"><col class="mac"></colgroup>' +
    '<tr>' +
    '<th>Metrics</th>' +
    '<th class="enl">Enlightened</th>' +
    '<th class="res">Resistance</th>' +
    '<th class="mac">__MACHINA__</th>' +
    '</tr>\n';

  const lines = [
    ['Portals', portals.enl.total, portals.res.total, portals.mac.total],
    ['avg Level', portals.enl.levels, portals.res.levels, portals.mac.levels],
    ['avg Health', portals.enl.health, portals.res.health, portals.mac.health],
    ['Level 8', portals.enl.level8, portals.res.level8, portals.mac.level8],
    ['Max Level', portals.enl.maxLevel, portals.res.maxLevel, portals.mac.maxLevel],
    ['Links', linksCount.enl, linksCount.res, linksCount.mac],
    ['Fields', fieldsCount.enl, fieldsCount.res, fieldsCount.mac],
  ];

  // the rows and their cells as arrays, which join with commas
  html += lines.map((line) => {
    const cells = line.map((cell) => `<td>${cell}</td>`);
    return `<tr>${cells}</tr>`;
  });

  html += '</table>';
  return html;
}

function displayScoreboard() {
  function toArr<T>(entities: Record<string, T>): T[] {
    return Object.keys(entities).map(function (guid) {
      return entities[guid];
    });
  }
  const bounds = window.map.getBounds();
  const portals = getPortalsInfo(toArr<PortalMarker>(window.portals), bounds);
  let html = '';
  if (portals) {
    const linksCount = getEntitiesCount(toArr<LinkLayer>(window.links), bounds);
    const fieldsCount = getEntitiesCount(toArr<FieldLayer>(window.fields), bounds);
    html += makeTable(portals, linksCount, fieldsCount);
  } else {
    html += '<p>Nothing to show!<p>';
  }

  if (window.map.getZoom() < 15) {
    html += '<p class="disclaimer"><b>Zoom in for a more accurate scoreboard!</b></p>';
  }

  html = '<div id="scoreboard">' + html + '</div>';
  if (window.useAppPanes()) {
    const parsed = document.createElement('div');
    parsed.innerHTML = html;
    const board = parsed.firstElementChild!;
    board.classList.add('mobile');
    document.body.append(board);
  } else {
    window.dialog({
      html: html,
      width: 'auto',
      dialogClass: 'ui-dialog-scoreboard',
      title: 'Scoreboard',
      id: 'Scoreboard',
    });
  }
}

function setup() {
  if (window.useAppPanes()) {
    window.app.addPane('plugin-Scoreboard', 'Scoreboard', 'scoreboard');
    window.addHook('paneChanged', function (pane: string) {
      if (pane === 'plugin-Scoreboard') {
        displayScoreboard();
      } else {
        document.getElementById('scoreboard')?.remove();
      }
    });
  } else {
    IITC.toolbox.addButton({
      label: 'Scoreboard',
      title: 'Display a dynamic scoreboard in the current view',
      action: displayScoreboard,
    });
  }

  const style = document.createElement('style');
  style.textContent =
    '\
    #scoreboard table { margin-top: 5px; border-collapse: collapse; width: 100%; background-color: #1b415e }\
    #scoreboard tr { border-bottom: 1px solid #0b314e; color: white; }\
    #scoreboard td, #scoreboard th { padding: 3px 10px; text-align: left; }\
    #scoreboard col.enl { background-color: #017f01; }\
    #scoreboard col.res { background-color: #005684; }\
    #scoreboard col.mac { background-color: #7f3333; }\
    #scoreboard .disclaimer { margin-top: 10px; color: yellow; }\
    #scoreboard.mobile { position: absolute; top: 0; width: 100%; }\
    ';
  document.head.append(style);
}
