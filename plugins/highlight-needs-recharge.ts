// @author         vita10gy
// @name           Highlight portals that need recharging
// @category       Highlighter
// @version        0.2.4
// @description    Use the portal fill color to denote if the portal needs recharging and how much.
//                 Yellow: above 85%. Orange: above 70%. Red: above 15%. Magenta: below 15%.

import type { HighlightData } from '../core/code/portal_highlighter';

interface HighlightNeedsRecharge {
  /** the health limits, highest first: a portal gets the style of the first one below its health */
  conditions: number[];
  /** `common`, and the style of each condition as `cond<limit>` */
  styles: Record<string, L.PathOptions>;
}

declare global {
  interface IITCPlugins {
    highlightNeedsRecharge: HighlightNeedsRecharge;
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
const highlightNeedsRecharge = {} as HighlightNeedsRecharge;
window.plugin.highlightNeedsRecharge = highlightNeedsRecharge;

highlightNeedsRecharge.conditions = [85, 70, 60, 45, 30, 15, 0];

highlightNeedsRecharge.styles = {
  common: {},
  cond85: {
    fillColor: 'yellow',
    fillOpacity: 0.5,
  },
  cond70: {
    fillColor: 'orange',
    fillOpacity: 0.5,
  },
  cond60: {
    fillColor: 'darkorange',
    fillOpacity: 0.5,
  },
  cond45: {
    fillColor: 'red',
    fillOpacity: 0.4,
  },
  cond30: {
    fillColor: 'red',
    fillOpacity: 0.6,
  },
  cond15: {
    fillColor: 'red',
    fillOpacity: 0.8,
  },
  cond0: {
    fillColor: 'magenta',
    fillOpacity: 1.0,
  },
};

function needsRecharge(data: HighlightData) {
  const d = data.portal.options.data;
  const health = d.health;

  if (health !== undefined && data.portal.options.team !== window.TEAM_NONE && health < 100) {
    const params = L.extend(
      {},
      highlightNeedsRecharge.styles.common,
      highlightNeedsRecharge.styles[
        'cond' +
          highlightNeedsRecharge.conditions.find(function (cond) {
            return cond < health;
          })
      ]
    );

    data.portal.setStyle(params);
  }
}

function setup() {
  IITC.portal.highlighter.add('Needs Recharge (Health)', needsRecharge);
}
