// @author         fragger
// @name           Pan control
// @category       Controls
// @version        0.2.5
// @description    Show a panning control on the map.

interface PanControl {
  /** the options of L.Control.Pan */
  options: L.ControlOptions & { panOffset?: number };
  /** the control, once on the map */
  control?: L.Control;
}

declare global {
  interface IITCPlugins {
    panControl: PanControl;
  }
}

declare module 'leaflet' {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the factory the included Leaflet.Pancontrol adds
  namespace control {
    function pan(options?: PanControl['options']): L.Control;
  }
}

const changelog = [
  {
    version: '0.2.5',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.4',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.3',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const panControl = {} as PanControl;
window.plugin.panControl = panControl;

panControl.options = {
  // position: 'topleft',
  // panOffset: 350
};

function setup() {
  loadLeafletPancontrol();

  const map = window.map;
  panControl.control = L.control.pan(panControl.options).addTo(map);

  if (!panControl.options.position) {
    // default: 'topleft'
    // to be above all controls
    const corner = document.querySelector('.leaflet-top.leaflet-left');
    const container = panControl.control.getContainer();
    if (corner && container) corner.append(container);
  }
}
setup.priority = 'low';

function loadLeafletPancontrol() {
  try {
    // https://github.com/kartena/Leaflet.Pancontrol
    // eslint-disable-next-line
    '@include_raw:external/L.Control.Pan.js@';
    const panStyle = document.createElement('style');
    panStyle.textContent = '@include_css:external/L.Control.Pan.css@';
    document.head.append(panStyle);
    const style = document.createElement('style');
    style.textContent = '@include_css:pan-control.css@';
    document.head.append(style);
  } catch (e) {
    console.error('L.Control.Pan.js loading failed');
    throw e;
  }
}
