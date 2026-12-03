// @author         vita10gy
// @name           Highlight portals by level color
// @category       Highlighter
// @version        0.2.4
// @description    Use the portal fill color to denote the portal level by using the game level colors.

import type { HighlightData } from '../core/code/portal_highlighter';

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

function highlightLevelColor(data: HighlightData) {
  const portal_level = data.portal.options.data.level;
  if (portal_level !== undefined) {
    const opacity = 0.6;
    data.portal.setStyle({ fillColor: window.COLORS_LVL[portal_level], fillOpacity: opacity });
  }
}

function setup() {
  IITC.portal.highlighter.add('Level Color', highlightLevelColor);
}
