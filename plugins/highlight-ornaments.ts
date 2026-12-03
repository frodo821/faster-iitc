// @author         jonatkins
// @name           Highlight portals with ornaments
// @category       Highlighter
// @version        0.2.5
// @description    Use the portal fill color to denote portals with additional 'ornament' markers.
//                 e.g. Anomaly portals

import type { HighlightData } from '../core/code/portal_highlighter';

interface HighlightOrnaments {
  styles: { common: L.PathOptions; [name: string]: L.PathOptions };
}

declare global {
  interface IITCPlugins {
    highlightOrnaments: HighlightOrnaments;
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
const highlightOrnaments = {} as HighlightOrnaments;
window.plugin.highlightOrnaments = highlightOrnaments;

highlightOrnaments.styles = {
  common: {
    fillColor: 'red',
    fillOpacity: 0.75,
  },
};

function ornamentshighlight(data: HighlightData) {
  const d = data.portal.options.data;
  if (d.ornaments && d.ornaments.length > 0) {
    // TODO? match specific cases of ornament name and/or portals with multiple ornaments, and highlight in different colours?

    const params = highlightOrnaments.styles.common;
    data.portal.setStyle(params);
  }
}

function setup() {
  IITC.portal.highlighter.add('Ornaments (anomaly portals)', ornamentshighlight);
}
