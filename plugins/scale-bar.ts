// @author         breunigs
// @name           Scale bar
// @category       Controls
// @version        0.1.5
// @description    Show scale bar on the map.

interface ScaleBar {
  /** the options of the scale control, over a maxWidth that suits the screen */
  options: L.Control.ScaleOptions;
  /** the control, once on the map */
  control?: L.Control.Scale;
}

declare global {
  interface IITCPlugins {
    scaleBar: ScaleBar;
  }
}

const changelog = [
  {
    version: '0.1.5',
    changes: ['Refactoring: use IITC.utils API instead of legacy globals'],
  },
  {
    version: '0.1.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const scaleBar = {} as ScaleBar;
window.plugin.scaleBar = scaleBar;

// Before you ask: yes, I explicitely turned off imperial units. Imperial units
// are worse than Internet Explorer 6 whirring fans combined. Upgrade to the metric
// system already.
scaleBar.options = {
  imperial: false,
  position: 'bottomright',
};

function setup() {
  const options = L.extend(
    {},
    {
      maxWidth: IITC.utils.isSmartphone() ? 100 : 200,
    },
    scaleBar.options
  );

  scaleBar.control = L.control.scale(options).addTo(window.map);
}
setup.priority = 'low';
