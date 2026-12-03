// @author         vita10gy
// @name           Highlight portals missing resonators
// @category       Highlighter
// @version        0.2.5
// @description    Use the portal fill color to denote if the portal is missing resonators.

import type { HighlightData } from '../core/code/portal_highlighter';

interface HighlightMissingResonators {
  styles: { common: L.PathOptions; [name: string]: L.PathOptions };
}

declare global {
  interface IITCPlugins {
    highlightMissingResonators: HighlightMissingResonators;
  }
}

const changelog = [
  {
    version: '0.2.5',
    changes: ['Refactoring: use IITC.portal API instead of legacy globals'],
  },
  {
    version: '0.2.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const highlightMissingResonators = {} as HighlightMissingResonators;
window.plugin.highlightMissingResonators = highlightMissingResonators;

highlightMissingResonators.styles = {
  common: {
    fillColor: 'red',
  },
};

function missingResonators(data: HighlightData) {
  if (data.portal.options.team !== window.TEAM_NONE) {
    const res_count = data.portal.options.data.resCount;

    if (res_count !== undefined && res_count < 8) {
      const fill_opacity = ((8 - res_count) / 8) * 0.85 + 0.15;
      // Hole per missing resonator
      const dash = new Array(8 - res_count + 1).join('1,4,') + '100,0';

      const params = L.extend({}, highlightMissingResonators.styles.common, { fillOpacity: fill_opacity, dashArray: dash });

      data.portal.setStyle(params);
    }
  }
}

function setup() {
  IITC.portal.highlighter.add('Portals Missing Resonators', missingResonators);
}
