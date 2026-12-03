// @author         johtata
// @name           Ornament icons extended
// @category       Layer
// @version        0.1.3
// @description    Additonal icons and names for beacons

import type { OrnamentIcon } from '../core/code/ornaments';

interface OrnamentIconsExt {
  (): void;
  /** where the definitions of ornament icons come from */
  jsonUrl: string;
  setIcons(externalIconDefinitions: Record<string, OrnamentIcon>): void;
}

declare global {
  interface IITCPlugins {
    ornamentIconsExt: OrnamentIconsExt;
  }
}

const changelog = [
  {
    version: '0.1.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// peNIA, peNEMESIS, peVIALUX, peVIANOIR, peAEIGSNOVA, etc.

// use own namespace for plugin
window.plugin.ornamentIconsExt = function () {} as OrnamentIconsExt;

window.plugin.ornamentIconsExt.jsonUrl = 'https://iitc.app/extras/ornaments/definitions_ext.json';

// append or overwrite external definitions
window.plugin.ornamentIconsExt.setIcons = function (externalIconDefinitions) {
  const localIconDefinitions = {
    // no local definitions here
  };
  window.ornaments.icon = { ...window.ornaments.icon, ...externalIconDefinitions, ...localIconDefinitions };
};

function setup() {
  fetch(window.plugin.ornamentIconsExt.jsonUrl).then((response) => {
    response.json().then((data) => {
      window.plugin.ornamentIconsExt.setIcons(data.ornaments);
    });
  });
}
