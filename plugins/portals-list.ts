// @author         teo96
// @name           Portals list
// @category       Info
// @version        0.4.6
// @description    Display a sortable list of all visible portals with full details about the team, resonators, links, etc.

import type { PortalMarker } from '../core/code/portal_marker';

/**
 * A column of the list. Plugins add their own to `fields`; see the comment above it for what each member does.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a column holds whatever value its plugin chooses
export interface PortalsListField<V = any> {
  title: string;
  value(portal: PortalMarker): V;
  sortValue?(value: V, portal: PortalMarker): unknown;
  /** null: the column cannot be sorted by */
  sort?: ((valueA: V, valueB: V, portalA: PortalMarker, portalB: PortalMarker) => number) | null;
  format?(cell: HTMLTableCellElement, portal: PortalMarker, value: V): void;
  /** -1: descending */
  defaultOrder?: number;
}

/** A portal of the list: its values, the values to sort by, one per field, and its row. */
export interface PortalsListEntry {
  portal: PortalMarker;
  values: unknown[];
  sortValues: unknown[];
  row: HTMLTableRowElement;
}

export interface PortalApGain {
  friendlyAp: number;
  enemyAp: number;
  destroyAp: number;
  destroyResoAp: number;
  captureAp: number;
}

export interface PortalsList {
  (): void;
  fields: PortalsListField[];
  listPortals: PortalsListEntry[];
  sortBy: number;
  sortOrder: number;
  /** 0: all; 1 to 4: a team; then the history filters; see FILTERS */
  filter: number;
  counts: Record<string, number>;
  FACTION_FILTERS: string[];
  FACTION_ABBREVS: string[];
  ALL_FACTION_FILTERS: string[];
  HISTORY_FILTERS: string[];
  FILTERS: string[];
  getPortals(): boolean;
  displayPL(): void;
  /** the filters, the table and a help text, in a div */
  portalTable(sortBy: number, sortOrder: number, filter: number, reversed: boolean): JQuery;
  getPortalLink(portal: PortalMarker): HTMLAnchorElement;
  onPaneChanged(pane: string): void;
  portalApGainMaths(resCount: number, linkCount: number, fieldCount: number): PortalApGain;
}

declare global {
  interface IITCPlugins {
    portalslist: PortalsList;
  }
}

const changelog = [
  {
    version: '0.4.6',
    changes: ['Use a Material Symbols icon for the mobile pane'],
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
    changes: ['Moved "portalApGainMaths" function from core to portalList plugin', 'IITC.toolbox API is used to create plugin buttons'],
  },
];

// use own namespace for plugin
window.plugin.portalslist = function () {} as PortalsList;

function abbreviate(label: string) {
  return label
    .replaceAll(/[^a-z]/gi, '')
    .substring(0, 3)
    .capitalize();
}

function zeroCounts() {
  return window.plugin.portalslist.FILTERS.reduce((prev: Record<string, number>, curr) => {
    prev[curr] = 0;
    return prev;
  }, {});
}

/*
 * plugins may add fields by appending their specifiation to the following list. The following members are supported:
 * title: String
 *     Name of the column. Required.
 * value: function(portal)
 *     The raw value of this field. Can by anything. Required, but can be dummy implementation if sortValue and format
 *     are implemented.
 * sortValue: function(value, portal)
 *     The value to sort by. Optional, uses value if omitted. The raw value is passed as first argument.
 * sort: function(valueA, valueB, portalA, portalB)
 *     Custom sorting function. See Array.sort() for details on return value. Both the raw values and the portal objects
 *     are passed as arguments. Optional. Set to null to disable sorting
 * format: function(cell, portal, value)
 *     Used to fill and format the cell, which is given as a DOM node. If omitted, the raw value is put in the cell.
 * defaultOrder: -1|1
 *     Which order should by default be used for this column. -1 means descending. Default: 1
 */

window.plugin.portalslist.fields = [
  {
    title: 'Portal Name',
    value: function (portal) {
      return portal.options.data.title;
    },
    sortValue: function (value: string) {
      return value.toLowerCase();
    },
    format: function (cell, portal) {
      cell.append(window.plugin.portalslist.getPortalLink(portal));
      cell.classList.add('portalTitle');
    },
  },
  {
    title: 'Level',
    value: function (portal) {
      return portal.options.data.level;
    },
    format: function (cell, portal, value: number) {
      cell.style.backgroundColor = window.COLORS_LVL[value];
      cell.textContent = 'L' + value;
    },
    defaultOrder: -1,
  },
  {
    title: 'Team',
    value: function (portal) {
      return portal.options.team;
    },
    format: function (cell, portal, value: number) {
      cell.textContent = window.plugin.portalslist.FACTION_ABBREVS[value];
    },
  },
  {
    title: 'Health',
    value: function (portal) {
      return portal.options.data.health;
    },
    sortValue: function (value: number, portal) {
      return portal.options.team === window.TEAM_NONE ? -1 : value;
    },
    format: function (cell, portal, value: number) {
      cell.classList.add('alignR');
      cell.textContent = portal.options.team === window.TEAM_NONE ? '-' : value + '%';
    },
    defaultOrder: -1,
  },
  {
    title: 'Res',
    value: function (portal) {
      return portal.options.data.resCount;
    },
    format: function (cell, portal, value: number) {
      cell.classList.add('alignR');
      // jQuery's text() left the cell empty for undefined
      cell.textContent = String(value ?? '');
    },
    defaultOrder: -1,
  },
  {
    title: 'Links',
    value: function (portal) {
      return IITC.portal.getLinks(portal.options.guid);
    },
    sortValue: function (value: { in: string[]; out: string[] }) {
      return value.in.length + value.out.length;
    },
    format: function (cell, portal, value: { in: string[]; out: string[] }) {
      cell.classList.add('alignR', 'help');
      cell.dataset.popover = 'In:\t' + value.in.length + '\nOut:\t' + value.out.length;
      cell.textContent = String(value.in.length + value.out.length);
    },
    defaultOrder: -1,
  },
  {
    title: 'Fields',
    value: function (portal) {
      return IITC.portal.getFieldsCount(portal.options.guid);
    },
    format: function (cell, portal, value: number) {
      cell.classList.add('alignR');
      // jQuery's text() left the cell empty for undefined
      cell.textContent = String(value ?? '');
    },
    defaultOrder: -1,
  },
  {
    title: 'AP',
    value: function (portal) {
      const links = IITC.portal.getLinks(portal.options.guid);
      const fields = IITC.portal.getFieldsCount(portal.options.guid);
      return window.plugin.portalslist.portalApGainMaths(portal.options.data.resCount!, links.in.length + links.out.length, fields);
    },
    sortValue: function (value: PortalApGain) {
      return value.enemyAp;
    },
    format: function (cell, portal, value: PortalApGain) {
      let title = '';
      if (window.teamStringToId(window.PLAYER.team) === portal.options.team) {
        title += `Friendly AP:\t${value.friendlyAp}\n- deploy ${8 - portal.options.data.resCount!} resonator(s)\n- upgrades/mods unknown\n`;
      }
      title += `Enemy AP:\t${value.enemyAp}\n- Destroy AP:\t${value.destroyAp}\n- Capture AP:\t${value.captureAp}`;

      cell.classList.add('alignR', 'help');
      cell.dataset.popover = title;
      cell.innerHTML = window.digits(value.enemyAp);
    },
    defaultOrder: -1,
  },
  {
    title: 'V/C',
    value: function (portal) {
      const history = portal.options.data.history;
      if (history) {
        return history.captured ? 2 : history.visited ? 1 : 0;
      }
      return -1;
    },
    format: function (cell, portal, value: number) {
      if (value === -1) {
        return;
      }
      cell.classList.add('history', ['unvisited', 'visited', 'captured'][value]);
      cell.insertAdjacentHTML('beforeend', '<div class="icon"></div>');
    },
  },
  {
    title: 'S',
    value: function (portal) {
      const history = portal.options.data.history;
      if (history) {
        return history.scoutControlled ? 1 : 0;
      }
      return -1;
    },
    format: function (cell, portal, value: number) {
      if (value === -1) {
        return;
      }
      cell.classList.add('history', ['unvisited', 'scoutControlled'][value]);
      cell.insertAdjacentHTML('beforeend', '<div class="icon"></div>');
    },
  },
];

// fill the listPortals array with portals avaliable on the map (level filtered portals will not appear in the table)
window.plugin.portalslist.getPortals = function () {
  // filter : 0 = All, 1 = Neutral, 2 = Res, 3 = Enl, -x = all but x
  let retval = false;

  const displayBounds = window.map.getBounds();

  window.plugin.portalslist.listPortals = [];
  for (const i in window.portals) {
    const portal: PortalMarker = window.portals[i];
    // eliminate offscreen portals (selected, and in padding)
    if (!displayBounds.contains(portal.getLatLng())) continue;

    if (!('title' in portal.options.data)) {
      continue; // filter out placeholder portals
    }

    retval = true;

    const counts = window.plugin.portalslist.counts;
    counts[window.plugin.portalslist.FACTION_FILTERS[portal.options.team]]++;

    if (portal.options.data.history!.visited) counts[window.plugin.portalslist.HISTORY_FILTERS[0]]++;
    if (portal.options.data.history!.captured) counts[window.plugin.portalslist.HISTORY_FILTERS[1]]++;
    if (portal.options.data.history!.scoutControlled) counts[window.plugin.portalslist.HISTORY_FILTERS[2]]++;

    // cache values and DOM nodes
    const row = document.createElement('tr');
    row.className = window.TEAM_TO_CSS[portal.options.team];
    const obj: PortalsListEntry = { portal: portal, values: [], sortValues: [], row: row };

    let cell = row.insertCell(-1);
    cell.className = 'alignR';

    window.plugin.portalslist.fields.forEach(function (field) {
      cell = row.insertCell(-1);

      const value = field.value(portal);
      obj.values.push(value);

      obj.sortValues.push(field.sortValue ? field.sortValue(value, portal) : value);

      if (field.format) {
        field.format(cell, portal, value);
      } else {
        cell.textContent = value;
      }
    });

    window.plugin.portalslist.listPortals.push(obj);
  }

  return retval;
};

window.plugin.portalslist.displayPL = function () {
  let list: HTMLElement;
  // plugins (e.g. bookmarks) can insert fields before the standard ones - so we need to search for the 'level' column
  window.plugin.portalslist.sortBy = window.plugin.portalslist.fields
    .map(function (f) {
      return f.title;
    })
    .indexOf('Level');
  window.plugin.portalslist.sortOrder = -1;
  window.plugin.portalslist.counts = zeroCounts();
  window.plugin.portalslist.filter = 0;

  if (window.plugin.portalslist.getPortals()) {
    list = window.plugin.portalslist.portalTable(
      window.plugin.portalslist.sortBy,
      window.plugin.portalslist.sortOrder,
      window.plugin.portalslist.filter,
      false
    )[0];
  } else {
    list = document.createElement('table');
    list.className = 'noPortals';
    list.innerHTML = '<tr><td>Nothing to show!</td></tr>';
  }

  const content = document.createElement('div');
  content.id = 'portalslist';
  content.append(list);
  if (window.useAppPanes()) {
    content.className = 'mobile';
    document.body.append(content);
  } else {
    window.dialog({
      html: content,
      dialogClass: 'ui-dialog-portalslist',
      title: 'Portal list: ' + window.plugin.portalslist.listPortals.length + ' ' + (window.plugin.portalslist.listPortals.length === 1 ? 'portal' : 'portals'),
      id: 'portal-list',
      width: 700,
    });
  }
};

window.plugin.portalslist.portalTable = function (sortBy, sortOrder, filter, reversed) {
  // save the sortBy/sortOrder/filter
  window.plugin.portalslist.sortBy = sortBy;
  window.plugin.portalslist.sortOrder = sortOrder;
  window.plugin.portalslist.filter = filter;

  let portals = window.plugin.portalslist.listPortals;
  const sortField = window.plugin.portalslist.fields[sortBy];

  portals.sort(function (a, b) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- values of a column, compared as they are
    const valueA: any = a.sortValues[sortBy];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- values of a column, compared as they are
    const valueB: any = b.sortValues[sortBy];

    if (sortField.sort) {
      return sortOrder * sortField.sort(valueA, valueB, a.portal, b.portal);
    }

    // FIXME: sort isn't stable, so re-sorting identical values can change the order of the list.
    // fall back to something constant (e.g. portal name?, portal GUID?),
    // or switch to a stable sort so order of equal items doesn't change
    return sortOrder * (valueA < valueB ? -1 : valueA > valueB ? 1 : 0);
  });

  if (filter !== 0) {
    portals = portals.filter(function (obj) {
      // the original compares booleans and numbers with ^, giving 0 or 1
      const xor = (a: boolean, b: boolean) => Number(a) ^ Number(b);
      switch (filter) {
        case 1:
        case 2:
        case 3:
        case 4:
          return xor(reversed, 1 + obj.portal.options.team === filter);
        case 5:
          return xor(reversed, obj.portal.options.data.history!.visited);
        case 6:
          return xor(reversed, obj.portal.options.data.history!.captured);
        case 7:
          return xor(reversed, obj.portal.options.data.history!.scoutControlled);
      }
    });
  }

  // the rows are kept between tables: a new table replaces the old one with jQuery, whose empty() also drops the
  // jQuery data and handlers that columns of other plugins may have put on their cells, as it always did
  const container = document.createElement('div');

  const filters = document.createElement('div');
  filters.className = 'filters';
  container.append(filters);

  const length = window.plugin.portalslist.listPortals.length;

  window.plugin.portalslist.FILTERS.forEach((label, i) => {
    let cell = filters.appendChild(document.createElement('div'));
    const filterName = 'filter' + abbreviate(label);
    cell.className = 'name ' + filterName;
    cell.textContent = label + ':';
    cell.dataset.popover = `Show only ${label} portals`;
    cell.addEventListener('click', function () {
      if (this.classList.contains('active')) {
        $('#portalslist')
          .empty()
          .append(window.plugin.portalslist.portalTable(sortBy, sortOrder, 0, false));
      } else {
        $('#portalslist')
          .empty()
          .append(window.plugin.portalslist.portalTable(sortBy, sortOrder, i, false));
      }
    });

    if (filter === i && !reversed) {
      cell.classList.add('active');
    }

    cell = filters.appendChild(document.createElement('div'));
    cell.className = 'count ' + filterName;

    if (i === 0) {
      cell.textContent = String(length);
    } else {
      cell.dataset.popover = `Hide ${label} portals `;
      cell.addEventListener('click', function () {
        if (this.classList.contains('active')) {
          $('#portalslist')
            .empty()
            .append(window.plugin.portalslist.portalTable(sortBy, sortOrder, 0, false));
        } else {
          $('#portalslist')
            .empty()
            .append(window.plugin.portalslist.portalTable(sortBy, sortOrder, i, true));
        }
      });

      if (filter === i && reversed) {
        cell.classList.add('active');
      }

      const name = window.plugin.portalslist.FILTERS[i];
      const count = window.plugin.portalslist.counts[name];
      cell.textContent = count + ' (' + Math.round((count / length) * 100) + '%)';
    }
  });

  const tableDiv = document.createElement('div');
  tableDiv.className = 'table-container';
  container.append(tableDiv);

  const table = document.createElement('table');
  table.className = 'portals';
  tableDiv.appendChild(table);

  const thead = table.appendChild(document.createElement('thead'));
  const row = thead.insertRow(-1);

  let cell = row.appendChild(document.createElement('th'));
  cell.textContent = '#';

  window.plugin.portalslist.fields.forEach(function (field, i) {
    cell = row.appendChild(document.createElement('th'));
    cell.textContent = field.title;
    if (field.sort !== null) {
      cell.classList.add('sortable');
      if (i === window.plugin.portalslist.sortBy) {
        cell.classList.add('sorted');
      }

      cell.addEventListener('click', function () {
        let order;
        if (i === sortBy) {
          order = -sortOrder;
        } else {
          order = field.defaultOrder! < 0 ? -1 : 1;
        }

        $('#portalslist')
          .empty()
          .append(window.plugin.portalslist.portalTable(i, order, filter, reversed));
      });
    }
  });

  portals.forEach(function (obj, i) {
    const row = obj.row;
    if (row.parentNode) row.parentNode.removeChild(row);

    row.cells[0].textContent = String(i + 1);

    table.appendChild(row);
  });

  container.insertAdjacentHTML(
    'beforeend',
    `<div class="disclaimer">Click on portals table headers to sort by that column.
Click on <b>${window.plugin.portalslist.ALL_FACTION_FILTERS.join(', ')}</b> to only show portals owned by that faction
 or on the number behind the factions to show all but those portals.
Click on <b>${window.plugin.portalslist.HISTORY_FILTERS.join(', ')}</b> to only show portals the user has a history for or on the number to hide those.
</div>`
  );

  return $(container);
};

// portal link - single click: select portal
//               double click: zoom to and select portal
// code from getPortalLink function by xelio from iitc: AP List - https://raw.github.com/breunigs/ingress-intel-total-conversion/gh-pages/plugins/ap-list.user.js
window.plugin.portalslist.getPortalLink = function (portal) {
  const coord = portal.getLatLng();
  const perma = IITC.portal.display.makePermalink(coord);

  // jQuery's event handlers seem to be removed when the nodes are remove from the DOM
  const link = document.createElement('a');
  link.textContent = portal.options.data.title!;
  link.href = perma;
  link.addEventListener(
    'click',
    function (ev) {
      IITC.portal.display.renderDetails(portal.options.guid);
      ev.preventDefault();
      return false;
    },
    false
  );
  link.addEventListener('dblclick', function (ev) {
    IITC.portal.zoomToAndShow(portal.options.guid, [coord.lat, coord.lng]);
    ev.preventDefault();
    return false;
  });
  return link;
};

window.plugin.portalslist.onPaneChanged = function (pane) {
  if (pane === 'plugin-portalslist') window.plugin.portalslist.displayPL();
  // jQuery's remove() lets jQuery UI widgets in the cells clean up after themselves
  else $('#portalslist').remove();
};

const setup = function () {
  window.plugin.portalslist.FACTION_FILTERS = window.TEAM_NAMES;
  window.plugin.portalslist.FACTION_ABBREVS = window.plugin.portalslist.FACTION_FILTERS.map(abbreviate);
  window.plugin.portalslist.ALL_FACTION_FILTERS = ['All', ...window.plugin.portalslist.FACTION_FILTERS];
  window.plugin.portalslist.HISTORY_FILTERS = ['Visited', 'Captured', 'Scout Controlled'];
  window.plugin.portalslist.FILTERS = [...window.plugin.portalslist.ALL_FACTION_FILTERS, ...window.plugin.portalslist.HISTORY_FILTERS];

  window.plugin.portalslist.listPortals = [];
  window.plugin.portalslist.sortBy = 1; // second column: level
  window.plugin.portalslist.sortOrder = -1;
  window.plugin.portalslist.counts = zeroCounts();
  window.plugin.portalslist.filter = 0;

  if (window.useAppPanes()) {
    window.app.addPane('plugin-portalslist', 'Portals list', 'list');
    window.addHook('paneChanged', window.plugin.portalslist.onPaneChanged);
  } else {
    IITC.toolbox.addButton({
      label: 'Portals list',
      title: 'Display a list of portals in the current view [t]',
      action: window.plugin.portalslist.displayPL,
      accesskey: 't',
    });
  }

  const style = document.createElement('style');
  style.type = 'text/css';
  style.innerHTML = '@include_string:portals-list.css@';
  document.head.append(style);
};

// given counts of resonators, links and fields, calculate the available AP
// doesn't take account AP for resonator upgrades or AP for adding mods
window.plugin.portalslist.portalApGainMaths = function (resCount, linkCount, fieldCount) {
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
