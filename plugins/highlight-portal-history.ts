// @author         Johtaja
// @name           Highlight portals based on history
// @category       Highlighter
// @version        0.3.4
// @description    Use the portal fill color to denote the portal has been visited, captured, scout controlled

import type { HighlightData } from '../core/code/portal_highlighter';

interface PortalsHistory {
  /**
   * The styles: `common`, `marked`, `semiMarked` and `commonOther` are templates; on setup the others are made from
   * them (`visited`, `captured`, `visitTarget`, `captureTarget`, `scoutControlled`, `scoutControllTarget`, and
   * `otherVC`, `otherNotVC`, `otherScout`, `otherNotScout` for the remaining portals)
   */
  styles: Record<string, L.PathOptions>;
}

declare global {
  interface IITCPlugins {
    portalHighlighterPortalsHistory: PortalsHistory;
  }
}

const changelog = [
  {
    version: '0.3.4',
    changes: ['Refactoring: use IITC.portal API instead of legacy globals'],
  },
  {
    version: '0.3.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.3.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.3.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const portalsHistory = {} as PortalsHistory;
window.plugin.portalHighlighterPortalsHistory = portalsHistory;

// exposed objects
portalsHistory.styles = {
  common: {
    fillOpacity: 1,
  },
  marked: {
    fillColor: 'red',
  },
  semiMarked: {
    fillColor: 'yellow',
  },
  commonOther: {
    // no action by default
  },
};

// whether a style sets nothing, counting what it inherits from its template (as $.isEmptyObject did)
function isEmptyStyle(style: L.PathOptions) {
  for (const name in style) return false;
  return true;
}

function highlightPortalsHistoryVisited(data: HighlightData) {
  const history = data.portal.options.data.history;
  if (!history) {
    return;
  }
  const s = portalsHistory.styles;
  if (history.captured) {
    data.portal.setStyle(s.captured);
  } else if (history.visited) {
    data.portal.setStyle(s.visited);
  } else if (!isEmptyStyle(s.otherVC)) {
    data.portal.setStyle(s.otherVC);
  }
}

function highlightPortalsHistoryNotVisited(data: HighlightData) {
  const history = data.portal.options.data.history;
  if (!history) {
    return;
  }
  const s = portalsHistory.styles;
  if (!history.visited) {
    data.portal.setStyle(s.visitTarget);
  } else if (!history.captured) {
    data.portal.setStyle(s.captureTarget);
  } else if (!isEmptyStyle(s.otherNotVC)) {
    data.portal.setStyle(s.otherNotVC);
  }
}

function highlightPortalsHistoryScoutControlled(data: HighlightData) {
  const history = data.portal.options.data.history;
  if (!history) {
    return;
  }
  const s = portalsHistory.styles;
  if (history.scoutControlled) {
    data.portal.setStyle(s.scoutControlled);
  } else if (!isEmptyStyle(s.otherScout)) {
    data.portal.setStyle(s.otherScout);
  }
}

function highlightPortalsHistoryNotScoutControlled(data: HighlightData) {
  const history = data.portal.options.data.history;
  if (!history) {
    return;
  }
  const s = portalsHistory.styles;
  if (!history.scoutControlled) {
    data.portal.setStyle(s.scoutControllTarget);
  } else if (!isEmptyStyle(s.otherNotScout)) {
    data.portal.setStyle(s.otherNotScout);
  }
}

// Creating styles based on a given template
function inherit(parentName: string, childNames: string[]) {
  const styles = portalsHistory.styles;
  childNames.forEach(function (name) {
    // Extension of _styles_ with a new _name_ object, created based on _parentName_ object.
    styles[name] = L.extend(L.Util.create(styles[parentName]), styles[name]);
  });
}

function setup() {
  inherit('common', ['marked', 'semiMarked']);
  inherit('semiMarked', ['visited', 'captureTarget']);
  inherit('marked', ['captured', 'visitTarget', 'scoutControlled', 'scoutControllTarget']);
  inherit('commonOther', ['otherVC', 'otherNotVC', 'otherScout', 'otherNotScout']);

  IITC.portal.highlighter.add('History: visited/captured', highlightPortalsHistoryVisited);
  IITC.portal.highlighter.add('History: not visited/captured', highlightPortalsHistoryNotVisited);
  IITC.portal.highlighter.add('History: scout controlled', highlightPortalsHistoryScoutControlled);
  IITC.portal.highlighter.add('History: not scout controlled', highlightPortalsHistoryNotScoutControlled);
}
