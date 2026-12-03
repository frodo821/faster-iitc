// @author         yenky
// @name           Portal count
// @category       Info
// @version        0.2.7
// @description    Display a list of all localized portals by level and faction.

import type { PortalMarker } from '../core/code/portal_marker';

interface LevelData {
  count: number;
  /** The number of portals of the level, by team. */
  teamCount: number[];
}

interface TeamData {
  count: number;
  /** The number of portals of the team, by level. */
  levelCount: number[];
}

interface PortalCounts {
  BAR_TOP: number;
  BAR_HEIGHT: number;
  BAR_WIDTH: number;
  BAR_PADDING: number;
  RADIUS_INNER: number;
  RADIUS_OUTER: number;
  nozeroes: boolean;
  portalDataByLevel: LevelData[];
  portalDataByTeam: TeamData[];
  withPlayerFactionStyles(factionFunction: (teamStyle: string, index: number) => void): void;
  createTableHtml(): string;
  appendOuterPieLayer(parent: JQuery, originAngle: number, team: number, total: number): void;
  createPieChart(total: number): JQuery;
  createSvgHtml(total: number): JQuery;
  getPortals(): void;
  makeBar(portals: number[], text: string, color: string, shift: number): JQuery;
  makePie(startAngle: number, endAngle: number, color: string, teamName: string): JQuery;
  makeRing(startAngle: number, endAngle: number, level: number): JQuery;
  format(str: string, ...values: unknown[]): string;
  onPaneChanged(pane: string): void;
}

declare global {
  interface IITCPlugins {
    portalcounts: PortalCounts;
  }
}

const changelog = [
  {
    version: '0.2.7',
    changes: ['Use a Material Symbols icon for the mobile pane'],
  },
  {
    version: '0.2.6',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.5',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.4',
    changes: ['IITC.toolbox API is used to create plugin buttons'],
  },
];

// use own namespace for plugin
window.plugin.portalcounts = {
  BAR_TOP: 20,
  BAR_HEIGHT: 180,
  BAR_WIDTH: 25,
  BAR_PADDING: 5,
  RADIUS_INNER: 70,
  RADIUS_OUTER: 100,
  nozeroes: true,
} as PortalCounts;

window.plugin.portalcounts.withPlayerFactionStyles = function (factionFunction: (teamStyle: string, index: number) => void) {
  window.TEAM_TO_CSS.forEach((teamStyle, index) => {
    // skip neutral faction
    if (index === window.TEAM_NONE) return;
    factionFunction(teamStyle, index);
  });
};

window.plugin.portalcounts.createTableHtml = function () {
  const self = window.plugin.portalcounts;
  let tableHtml = '<table><tr><th></th>';
  self.withPlayerFactionStyles((teamStyle, index) => {
    tableHtml += `<th class="${teamStyle}">${window.TEAM_NAMES[index]}</th>`;
  });
  tableHtml += '</tr>';

  for (let level = window.MAX_PORTAL_LEVEL; level > 0; level--) {
    const rowTitle = 'Level ' + level;
    const levelData = self.portalDataByLevel[level];
    tableHtml += '<tr' + (levelData.count ? '' : ' class="zeroes"') + '>';
    tableHtml += `<td class="L${level}">${rowTitle}</td>`;
    self.withPlayerFactionStyles((teamStyle, index) => {
      tableHtml += `<td class="${teamStyle}">${levelData.teamCount[index]}</td>`;
    });
    tableHtml += '</tr>';
  }

  const neutralData = self.portalDataByLevel[0];
  tableHtml += '<tr' + (neutralData.count - neutralData.teamCount[window.TEAM_NONE] ? '' : ' class="zeroes"') + '>';
  tableHtml += `<td class="L0">Placeholders</td>`;
  self.withPlayerFactionStyles((teamStyle, index) => {
    tableHtml += `<td class="${teamStyle}">${neutralData.teamCount[index]}</td>`;
  });
  tableHtml += '</tr>';

  tableHtml += '<tr><th>Total:</th>';
  self.withPlayerFactionStyles((styleName, teamIndex) => {
    tableHtml += `<td class="${styleName}">${self.portalDataByTeam[teamIndex].count}</td>`;
  });
  tableHtml += '</tr>';
  tableHtml += `<tr><td>Neutral:</td><td colspan="${window.TEAM_NAMES.length - 1}">${self.portalDataByTeam[window.TEAM_NONE].count}</td></tr></table>`;
  return tableHtml;
};

window.plugin.portalcounts.appendOuterPieLayer = function (parent: JQuery, originAngle: number, team: number, total: number) {
  const self = window.plugin.portalcounts;
  let startAngle = originAngle;
  self.portalDataByTeam[team].levelCount.forEach((value, index) => {
    const endAngle = startAngle + value / total;
    self.makeRing(startAngle, endAngle, index).appendTo(parent);
    startAngle = endAngle;
  });
};

window.plugin.portalcounts.createPieChart = function (total: number) {
  const self = window.plugin.portalcounts;
  // pie graph
  const g = $('<g>').attr(
    'transform',
    self.format('translate(%s,%s)', (window.TEAM_NAMES.length + 1) * (self.BAR_WIDTH + self.BAR_PADDING) + self.RADIUS_OUTER, self.RADIUS_OUTER)
  );

  // inner parts - factions
  let startAngle = 0;
  window.COLORS.forEach((value, index) => {
    const endAngle = startAngle + self.portalDataByTeam[index].count / total;
    self.makePie(startAngle, endAngle, value, window.TEAM_NAMES[index]).appendTo(g);
    self.appendOuterPieLayer(g, startAngle, index, total);

    startAngle = endAngle;
  });
  // // black line from center to top
  // $('<line>')
  // .attr({
  //   x1            : self.resP < self.enlP ? 0.5 : -0.5,
  //   y1            : 0,
  //   x2            : self.resP < self.enlP ? 0.5 : -0.5,
  //   y2            : -self.RADIUS_OUTER,
  //   stroke        : '#000',
  //   'stroke-width': 1
  // })
  // .appendTo(g);
  //
  // // if there are no neutral portals, draw a black line between res and enl
  // if(self.neuP == 0) {
  //   var x = Math.sin((0.5 - self.resP / total) * 2 * Math.PI) * self.RADIUS_OUTER;
  //   var y = Math.cos((0.5 - self.resP / total) * 2 * Math.PI) * self.RADIUS_OUTER;
  //
  //   $('<line>')
  //   .attr({
  //     x1            : self.resP < self.enlP ? 0.5 : -0.5,
  //     y1            : 0,
  //     x2            : x,
  //     y2            : y,
  //     stroke        : '#000',
  //     'stroke-width': 1
  //   })
  //   .appendTo(g);
  // }

  return g;
};

window.plugin.portalcounts.createSvgHtml = function (total: number) {
  const self = window.plugin.portalcounts;

  const pieDiameter = 2 * self.RADIUS_OUTER;
  const totalWidth = (window.TEAM_NAMES.length + 1) * (self.BAR_WIDTH + self.BAR_PADDING) + pieDiameter;
  const bestHeight = Math.max(self.BAR_HEIGHT, pieDiameter);
  const svg = $('<svg width="' + totalWidth + '" height="' + bestHeight + '">').css('margin-top', 10);
  const all = Object.keys(self.portalDataByLevel).map((value, index) => {
    return self.portalDataByLevel[index].count;
  });

  // bar graphs
  self.makeBar(all, 'All', '#FFFFFF', 0).appendTo(svg);
  self.withPlayerFactionStyles((styleName, team) => {
    self
      .makeBar(self.portalDataByTeam[team].levelCount, window.TEAM_NAMES[team], window.COLORS[team], team * (self.BAR_WIDTH + self.BAR_PADDING))
      .appendTo(svg);
  });

  self.createPieChart(total).appendTo(svg);

  return svg;
};

// count portals for each level available on the map
window.plugin.portalcounts.getPortals = function () {
  // console.log('** getPortals');
  const self = window.plugin.portalcounts;
  const displayBounds = window.map.getBounds();

  self.portalDataByLevel = [...Array(window.MAX_PORTAL_LEVEL + 1).keys()].reduce((p: LevelData[], c) => {
    p[c] = {
      count: 0,
      teamCount: Array(window.TEAM_TO_CSS.length).fill(0),
    };
    return p;
  }, []);

  self.portalDataByTeam = window.TEAM_TO_CSS.reduce((p: TeamData[], c, i) => {
    p[i] = {
      count: 0,
      levelCount: Array(window.MAX_PORTAL_LEVEL + 1).fill(0),
    };
    return p;
  }, []);

  let total = 0;
  for (const i in window.portals) {
    const portal: PortalMarker = window.portals[i];
    const level = portal.options.level;
    const team = portal.options.team;
    // just count portals in viewport
    if (!displayBounds.contains(portal.getLatLng())) continue;

    total++;

    const levelData = self.portalDataByLevel[level];
    levelData.count++;
    levelData.teamCount[team]++;

    const teamData = self.portalDataByTeam[team];
    teamData.count++;
    teamData.levelCount[level]++;
  }

  let counts = '';
  if (total > 0) {
    counts += self.createTableHtml();
    counts += $('<div>').append(self.createSvgHtml(total)).html();
  } else {
    counts += '<p>No Portals in range!</p>';
  }

  if (!IITC.map.tiles.getDataZoomParameters().hasPortals) {
    counts += '<p class="help"><b>Warning</b>: Portal counts is inaccurate when zoomed to link-level</p>';
  }

  const title = total + ' ' + (total === 1 ? 'portal' : 'portals');

  if (window.useAppPanes()) {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="portalcounts" class="mobile">' +
        `<div class="ui-dialog-titlebar"><span class="ui-dialog-title ui-dialog-title-active">${title}</span></div>` +
        counts +
        '</div>'
    );
  } else {
    window.dialog({
      html: '<div id="portalcounts">' + counts + '</div>',
      title: 'Portal counts: ' + title,
      id: 'plugin-portal-counts',
      width: 'auto',
    });
  }
  if (window.plugin.portalcounts.nozeroes) {
    document.getElementById('portalcounts')?.classList.add('nozeroes');
  }
  document.querySelectorAll('#portalcounts svg').forEach((svg) => {
    svg.addEventListener('click', function () {
      document.getElementById('portalcounts')?.classList.toggle('nozeroes');
    });
  });
};

window.plugin.portalcounts.makeBar = function (portals: number[], text: string, color: string, shift: number) {
  const self = window.plugin.portalcounts;
  const g = $('<g>').attr('transform', `translate(${shift},0)`);
  const sum = portals.reduce(function (a, b) {
    return a + b;
  });
  let top = self.BAR_TOP;

  if (sum !== 0) {
    for (let i = portals.length - 1; i >= 0; i--) {
      if (!portals[i]) continue;
      const height = (self.BAR_HEIGHT * portals[i]) / sum;
      $('<rect>')
        .attr({
          x: 0,
          y: top,
          width: self.BAR_WIDTH,
          height: height,
          fill: window.COLORS_LVL[i],
          title: 'L' + i,
        })
        .appendTo(g);
      top += height;
    }
  }

  $('<text>')
    .html(
      text
        .replaceAll(/[^a-z]/gi, '')
        .substring(0, 3)
        .toLowerCase()
        .capitalize()
    )
    .attr({
      x: self.BAR_WIDTH * 0.5,
      y: self.BAR_TOP * 0.75,
      fill: color,
      'text-anchor': 'middle',
      title: text,
    })
    .appendTo(g);

  return g;
};

window.plugin.portalcounts.makePie = function (startAngle: number, endAngle: number, color: string, teamName: string) {
  if (startAngle === endAngle) return $([]); // return empty element query

  const self = window.plugin.portalcounts;
  const large_arc = endAngle - startAngle > 0.5 ? 1 : 0;

  let labelAngle = (endAngle + startAngle) / 2;
  const label = Math.round((endAngle - startAngle) * 100) + '%';

  startAngle = 0.5 - startAngle;
  endAngle = 0.5 - endAngle;
  labelAngle = 0.5 - labelAngle;

  const p1x = Math.sin(startAngle * 2 * Math.PI) * self.RADIUS_INNER;
  const p1y = Math.cos(startAngle * 2 * Math.PI) * self.RADIUS_INNER;
  let p2x = Math.sin(endAngle * 2 * Math.PI) * self.RADIUS_INNER;
  const p2y = Math.cos(endAngle * 2 * Math.PI) * self.RADIUS_INNER;
  const lx = (Math.sin(labelAngle * 2 * Math.PI) * self.RADIUS_INNER) / 1.5;
  const ly = (Math.cos(labelAngle * 2 * Math.PI) * self.RADIUS_INNER) / 1.5;

  // for a full circle, both coordinates would be identical, so no circle would be drawn
  if (startAngle === 0.5 && endAngle === -0.5) p2x -= 1e-5;

  const text = $('<text>')
    .attr({
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      x: lx,
      y: ly,
      title: teamName,
    })
    .html(label);

  const path = $('<path>').attr({
    fill: color,
    d: self.format('M %s,%s A %s,%s 0 %s 1 %s,%s L 0,0 z', p1x, p1y, self.RADIUS_INNER, self.RADIUS_INNER, large_arc, p2x, p2y),
    title: teamName,
  });

  return path.add(text); // concat path and text
};

window.plugin.portalcounts.makeRing = function (startAngle: number, endAngle: number, level: number) {
  const self = window.plugin.portalcounts;
  const large_arc = endAngle - startAngle > 0.5 ? 1 : 0;

  startAngle = 0.5 - startAngle;
  endAngle = 0.5 - endAngle;

  const p1x = Math.sin(startAngle * 2 * Math.PI) * self.RADIUS_OUTER;
  const p1y = Math.cos(startAngle * 2 * Math.PI) * self.RADIUS_OUTER;
  let p2x = Math.sin(endAngle * 2 * Math.PI) * self.RADIUS_OUTER;
  const p2y = Math.cos(endAngle * 2 * Math.PI) * self.RADIUS_OUTER;
  let p3x = Math.sin(endAngle * 2 * Math.PI) * self.RADIUS_INNER;
  const p3y = Math.cos(endAngle * 2 * Math.PI) * self.RADIUS_INNER;
  const p4x = Math.sin(startAngle * 2 * Math.PI) * self.RADIUS_INNER;
  const p4y = Math.cos(startAngle * 2 * Math.PI) * self.RADIUS_INNER;

  // for a full circle, both coordinates would be identical, so no circle would be drawn
  if (startAngle === 0.5 && endAngle === -0.5) {
    p2x -= 1e-5;
    p3x -= 1e-5;
  }

  return $('<path>').attr({
    fill: window.COLORS_LVL[level],
    d:
      self.format('M %s,%s ', p1x, p1y) +
      self.format('A %s,%s 0 %s 1 %s,%s ', self.RADIUS_OUTER, self.RADIUS_OUTER, large_arc, p2x, p2y) +
      self.format('L %s,%s ', p3x, p3y) +
      self.format('A %s,%s 0 %s 0 %s,%s ', self.RADIUS_INNER, self.RADIUS_INNER, large_arc, p4x, p4y) +
      'Z',
    title: 'L' + level,
  });
};

window.plugin.portalcounts.format = function (str: string, ...values: unknown[]) {
  const re = /%s/;
  for (let i = 0; i < values.length; i++) {
    str = str.replace(re, values[i] as string);
  }
  return str;
};

window.plugin.portalcounts.onPaneChanged = function (pane: string) {
  if (pane === 'plugin-portalcounts') window.plugin.portalcounts.getPortals();
  else document.getElementById('portalcounts')?.remove();
};

const setup = function () {
  if (window.useAppPanes()) {
    window.app.addPane('plugin-portalcounts', 'Portal counts', 'data_usage');
    window.addHook('paneChanged', window.plugin.portalcounts.onPaneChanged);
  } else {
    IITC.toolbox.addButton({
      label: 'Portal counts',
      title: 'Display a summary of portals in the current view',
      action: window.plugin.portalcounts.getPortals,
    });
  }

  const style = document.createElement('style');
  style.textContent =
    '#portalcounts.mobile {background: transparent; border: 0 none !important; height: 100% !important; width: 100% !important; left: 0 !important; top: 0 !important; position: absolute; overflow: auto; z-index: 9000 !important; }' +
    '#portalcounts table {margin-top:5px; border-collapse: collapse; empty-cells: show; width:100%; clear: both;}' +
    '#portalcounts table td, #portalcounts table th {border-bottom: 1px solid #0b314e; padding:3px; color:white; background-color:#1b415e}' +
    '#portalcounts table tr.res th {  background-color: #005684; }' +
    '#portalcounts table tr.enl th {  background-color: #017f01; }' +
    '#portalcounts table th { text-align: center;}' +
    '#portalcounts table td { text-align: center;}' +
    '#portalcounts table td.L0 { background-color: #000000 !important;}' +
    '#portalcounts table td.L1 { background-color: #FECE5A !important;}' +
    '#portalcounts table td.L2 { background-color: #FFA630 !important;}' +
    '#portalcounts table td.L3 { background-color: #FF7315 !important;}' +
    '#portalcounts table td.L4 { background-color: #E40000 !important;}' +
    '#portalcounts table td.L5 { background-color: #FD2992 !important;}' +
    '#portalcounts table td.L6 { background-color: #EB26CD !important;}' +
    '#portalcounts table td.L7 { background-color: #C124E0 !important;}' +
    '#portalcounts table td.L8 { background-color: #9627F4 !important;}' +
    '#portalcounts table td:nth-child(1) { text-align: left;}' +
    '#portalcounts table th:nth-child(1) { text-align: left;}' +
    '#portalcounts table th:nth-child(1) { text-align: left;}' +
    '#portalcounts.nozeroes table tr.zeroes { display: none;}';
  document.head.append(style);
};
