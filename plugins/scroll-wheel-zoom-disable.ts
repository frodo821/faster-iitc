// @author         jonatkins
// @name           Disable mouse wheel zoom
// @category       Tweaks
// @version        0.1.3
// @description    Disable the use of mouse wheel to zoom. The map zoom controls or keyboard are still available.

interface ScrollWheelZoomDisable {
  (): void;
  setup(): void;
}

declare global {
  interface IITCPlugins {
    scrollWheelZoomDisable: ScrollWheelZoomDisable;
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

// use own namespace for plugin
window.plugin.scrollWheelZoomDisable = function () {} as ScrollWheelZoomDisable;

window.plugin.scrollWheelZoomDisable.setup = function () {
  window.map.scrollWheelZoom.disable();
};

const setup = window.plugin.scrollWheelZoomDisable.setup;
