// @author         jonatkins
// @name           Highlight high level portals
// @category       Highlighter
// @version        0.2.4
// @description    Use the portal fill color to denote high level portals: Purple L8, Red L7, Orange L6

import type { HighlightData } from '../core/code/portal_highlighter';

interface HighlightHighLevel {
  /** `common`, and the style of each level as `level<n>` */
  styles: Record<string, L.PathOptions>;
}

declare global {
  interface IITCPlugins {
    highlightHighLevel: HighlightHighLevel;
  }
}

const changelog = [
  {
    version: '0.2.4',
    changes: ['Refactoring: use IITC.portal API instead of legacy globals'],
  },
  {
    version: '0.2.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const highLevel = {} as HighlightHighLevel;
window.plugin.highlightHighLevel = highLevel;

highLevel.styles = {
  common: {
    fillOpacity: 0.7,
  },
  level6: {
    fillColor: 'orange',
  },
  level7: {
    fillColor: 'red',
  },
  level8: {
    fillColor: 'magenta',
  },
};

function highlightHighLevel(data: HighlightData) {
  const portal_level = data.portal.options.data.level;
  if (portal_level === undefined) return; // continue on 0..8
  const newStyle: L.PathOptions = L.extend({}, highLevel.styles.common, highLevel.styles['level' + portal_level]);

  if (newStyle.fillColor) {
    data.portal.setStyle(newStyle);
  }
}

function setup() {
  IITC.portal.highlighter.add('Higher Level Portals', highlightHighLevel);
}
