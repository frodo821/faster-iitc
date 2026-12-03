// @author         jonatkins
// @name           Highlight inactive portals
// @category       Highlighter
// @version        0.2.4
// @description    Use the portal fill color to denote if the portal is unclaimed with no recent activity.
//                 Shades of red from one week to one month, then tinted to purple for longer.
//                 May also highlight captured portals that are stuck and fail to decay every 24 hours.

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

function highlightInactivePortals(data: HighlightData) {
  if (data.portal.options.timestamp > 0) {
    const daysUnmodified = (new Date().getTime() - data.portal.options.timestamp) / (24 * 60 * 60 * 1000);
    if (daysUnmodified >= 7) {
      const fill_opacity = Math.min(1, ((daysUnmodified - 7) / 24) * 0.85 + 0.15);
      const blue = Math.max(0, Math.min(255, Math.round(((daysUnmodified - 31) / 62) * 255)));
      const colour = 'rgb(255,0,' + blue + ')';
      const params = { fillColor: colour, fillOpacity: fill_opacity };
      data.portal.setStyle(params);
    }
  }
}

function setup() {
  IITC.portal.highlighter.add('Inactive Portals', highlightInactivePortals);
}
