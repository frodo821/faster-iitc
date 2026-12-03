// @author         fragger
// @name           Zoom slider
// @category       Controls
// @version        0.2.4
// @description    Show a zoom slider on the map instead of the zoom buttons.

interface ZoomSlider {
  /** the options of L.Control.Zoomslider */
  options: L.ControlOptions & { stepHeight?: number; knobHeight?: number; styleNS?: string };
  /** the control, once on the map */
  control?: L.Control;
}

declare global {
  interface IITCPlugins {
    zoomSlider: ZoomSlider;
  }
}

declare module 'leaflet' {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the factory the included Leaflet.zoomslider adds
  namespace control {
    function zoomslider(options?: ZoomSlider['options']): L.Control;
  }
}

const changelog = [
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
const zoomSlider = {} as ZoomSlider;
window.plugin.zoomSlider = zoomSlider;

zoomSlider.options = {
  // Height of zoom-slider.png in px
  // stepHeight: 8,
  // Height of the knob div in px (including border)
  // knobHeight: 6,
  // styleNS: 'leaflet-control-zoomslider'
};

function setup() {
  loadLeafletZoomslider();

  const map = window.map;
  if (map.zoomControl && (map.zoomControl as L.Control.Zoom & { _map?: L.Map })._map) {
    map.zoomControl.remove();
  }
  zoomSlider.control = L.control.zoomslider(zoomSlider.options).addTo(map);
}

function loadLeafletZoomslider() {
  try {
    // https://github.com/kartena/Leaflet.zoomslider
    // eslint-disable-next-line
    '@include_raw:external/L.Control.Zoomslider.js@';
    const sliderStyle = document.createElement('style');
    sliderStyle.textContent = '@include_string:external/L.Control.Zoomslider.css@';
    document.head.append(sliderStyle);
    const style = document.createElement('style');
    style.textContent = '@include_string:zoom-slider.css@';
    document.head.append(style);
  } catch (e) {
    console.error('L.Control.Zoomslider.js loading failed');
    throw e;
  }
}
