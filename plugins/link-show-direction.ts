// @author         jonatkins
// @name           Direction of links on map
// @category       Tweaks
// @version        0.2.4
// @description    Show the direction of links on the map by adding short dashes to the line at the origin portal.

import type { LinkLayer } from '../core/code/map_renderer';

/** The geodesic classes of core/external/L.Geodesic.js, which @types/leaflet does not know. */
type GeodesicLeaflet = typeof L & { GeodesicPolyline: typeof L.Polyline };

interface LinkShowDirection {
  (): void;
  ANIMATE_UPDATE_TIME: number;
  /** the dash arrays of the frames of each style, by its name */
  styles: Record<string, (string | null)[]>;
  dashArray: string | null;
  frame: number;
  moving: boolean;
  drawtools: boolean;
  restylePending: boolean;
  mode: string;
  timer?: ReturnType<typeof setTimeout>;
  restyle: () => void;
  onMoveEnd: () => void;
  animateLinks(): void;
  addAllLinkStyles(): void;
  addLinkStyle(link: L.Path): void;
  removeDrawToolsStyle(): void;
  registerOptions: () => void;
  migrateOptions: () => void;
  setup(): void;
}

declare global {
  interface IITCPlugins {
    linkShowDirection: LinkShowDirection;
  }
}

const changelog = [
  {
    version: '0.2.4',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.3',
    changes: ['Default value for link show direction mode was set to Static near origin', 'IITC.toolbox API is used to create plugin buttons'],
  },
  {
    version: '0.2.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.linkShowDirection = function () {} as LinkShowDirection;
window.plugin.linkShowDirection.ANIMATE_UPDATE_TIME = 1000; // 1000ms = 1s

// Hack:
// 100000 - a large enough number to be the equivalent of 100%, which is not supported Leaflet when displaying with canvas
window.plugin.linkShowDirection.styles = {
  Disabled: [null],
  'Static *': ['30,5,15,5,15,5,2,5,2,5,2,5,2,5,30,0'],
  'Static near origin': ['10,5,5,5,5,5,5,5,100000'],
  'Animate near origin': [
    '10,5,5,5,5,5,5,5,100000',
    '12,5,5,5,5,5,5,3,100000',
    '14,5,5,5,5,5,5,1,100000',
    '10,1,5,5,5,5,5,5,100000',
    '10,3,5,5,5,5,5,5,100000',
  ],
  'Animate full link': ['4,6,4,6,4,6,4,6', '0,2,4,6,4,6,4,4', '0,4,4,6,4,6,4,2', '0,6,4,6,4,6,4,0', '2,6,4,6,4,6,2,0'],
};
window.plugin.linkShowDirection.dashArray = null;
window.plugin.linkShowDirection.frame = 0;
window.plugin.linkShowDirection.moving = false;
window.plugin.linkShowDirection.drawtools = false;
// an option changed while the map moved; animateLinks skips frames then, so moveend restyles
window.plugin.linkShowDirection.restylePending = false;

// applies a changed option now, or once the map stops moving
window.plugin.linkShowDirection.restyle = () => {
  if (window.plugin.linkShowDirection.moving) {
    window.plugin.linkShowDirection.restylePending = true;
    return;
  }
  window.plugin.linkShowDirection.animateLinks();
};

window.plugin.linkShowDirection.onMoveEnd = () => {
  window.plugin.linkShowDirection.moving = false;
  if (!window.plugin.linkShowDirection.restylePending) return;
  window.plugin.linkShowDirection.restylePending = false;
  window.plugin.linkShowDirection.animateLinks();
};

window.plugin.linkShowDirection.animateLinks = function () {
  let frames = window.plugin.linkShowDirection.styles[window.plugin.linkShowDirection.mode];
  if (!frames) frames = [null];

  if (!window.plugin.linkShowDirection.moving) {
    let frame = window.plugin.linkShowDirection.frame;
    frame = (frame + 1) % frames.length;
    window.plugin.linkShowDirection.frame = frame;

    window.plugin.linkShowDirection.dashArray = frames[frame];
    window.plugin.linkShowDirection.addAllLinkStyles();
  }

  if (frames.length < 2) return; // no animation needed

  // browsers don't render the SVG style changes until after the timer function has finished.
  // this means if we start the next timeout in here a lot of the delay time will be taken by the browser itself
  // re-rendering the screen. in the worst case, the timer will run out before the render completes, and fire immediately
  // this would mean the user has no chance to interact with IITC
  // to prevent this, create a short timer that then sets the timer for the next frame. if the browser is slow to render,
  // the short timer should fire later, at which point the desired ANIMATE_UPDATE_TIME timer is started
  clearTimeout(window.plugin.linkShowDirection.timer);
  window.plugin.linkShowDirection.timer = setTimeout(function () {
    clearTimeout(window.plugin.linkShowDirection.timer);
    window.plugin.linkShowDirection.timer = setTimeout(window.plugin.linkShowDirection.animateLinks, window.plugin.linkShowDirection.ANIMATE_UPDATE_TIME);
  }, 10);
};

window.plugin.linkShowDirection.addAllLinkStyles = function () {
  for (const guid in window.links) {
    window.plugin.linkShowDirection.addLinkStyle(window.links[guid]);
  }

  if (window.plugin.drawTools && window.plugin.linkShowDirection.drawtools) {
    window.plugin.drawTools.drawnItems.eachLayer(function (layer: L.Layer) {
      if (layer instanceof (L as GeodesicLeaflet).GeodesicPolyline) window.plugin.linkShowDirection.addLinkStyle(layer);
    });
  }
};

window.plugin.linkShowDirection.addLinkStyle = function (link) {
  // null removes the dashes, which the types of Leaflet leave out
  link.setStyle({ dashArray: window.plugin.linkShowDirection.dashArray as string });
};

window.plugin.linkShowDirection.removeDrawToolsStyle = function () {
  if (!window.plugin.drawTools) return;

  window.plugin.drawTools.drawnItems.eachLayer(function (layer: L.Layer) {
    if (layer instanceof (L as GeodesicLeaflet).GeodesicPolyline) layer.setStyle({ dashArray: null as unknown as string });
  });
};

window.plugin.linkShowDirection.registerOptions = () => {
  IITC.options.register('link-show-direction', {
    title: 'Link direction',
    shortcut: { label: 'LinkDirection Opt' },
    blocks: [
      {
        type: 'select',
        key: 'mode',
        title: 'Link direction style',
        description:
          "Static *: six segments show each link's direction, two long ones on the origin's side followed by four short ones on the destination's side",
        choices: () => Object.keys(window.plugin.linkShowDirection.styles),
        default: 'Static near origin',
        onChange: (mode: string) => {
          window.plugin.linkShowDirection.mode = mode;
          window.plugin.linkShowDirection.restyle();
        },
      },
      {
        type: 'boolean',
        key: 'drawtools',
        title: 'Apply to DrawTools',
        visible: () => Boolean(window.plugin.drawTools),
        onChange: (apply: boolean) => {
          window.plugin.linkShowDirection.drawtools = apply;
          if (apply) window.plugin.linkShowDirection.restyle();
          else window.plugin.linkShowDirection.removeDrawToolsStyle();
        },
      },
    ],
  });
};

// the options of older builds, kept as plain strings under keys of their own; each moves once, as a value the
// declaration accepts, and its key goes, so a value set back to the default later is not moved again
window.plugin.linkShowDirection.migrateOptions = () => {
  const legacy: [string, string, (stored: string) => string | boolean][] = [
    ['plugin-linkshowdirection-mode', 'link-show-direction.mode', (mode) => mode],
    ['plugin-linkshowdirection-drawtools', 'link-show-direction.drawtools', (apply) => apply === 'true'],
  ];
  for (const [legacyKey, key, convert] of legacy) {
    const stored = localStorage.getItem(legacyKey);
    if (stored === null) continue;
    IITC.options.set(key, convert(stored), { source: 'legacy' });
    localStorage.removeItem(legacyKey);
  }
};

window.plugin.linkShowDirection.setup = function () {
  window.plugin.linkShowDirection.registerOptions();
  window.plugin.linkShowDirection.migrateOptions();

  window.addHook('linkAdded', function (data: { link: LinkLayer }) {
    window.plugin.linkShowDirection.addLinkStyle(data.link);
  });

  window.plugin.linkShowDirection.mode = IITC.options.get('link-show-direction.mode') as string;
  window.plugin.linkShowDirection.drawtools = IITC.options.get('link-show-direction.drawtools') as boolean;
  window.plugin.linkShowDirection.animateLinks();

  // set up move start/end handlers to pause animations while moving
  window.map.on('movestart', function () {
    window.plugin.linkShowDirection.moving = true;
  });
  window.map.on('moveend', window.plugin.linkShowDirection.onMoveEnd);
};

const setup = window.plugin.linkShowDirection.setup;
