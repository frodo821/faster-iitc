// @author         jonatkins
// @name           Blank map
// @category       Map Tiles
// @version        0.1.7
// @description    Add a blank map layer - no roads or other features.

const changelog = [
  {
    version: '0.1.7',
    changes: ['Report the layer as light or dark for theme switching'],
  },
  {
    version: '0.1.6',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.5',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.4',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const mapTileBlank = {} as { addLayer(): void };

mapTileBlank.addLayer = function () {
  const blankOpt = { attribution: '', maxNativeZoom: 18, maxZoom: 21 };
  const blankWhite = new L.TileLayer('@include_img:images/basemap-blank-tile-white.png@', blankOpt);
  const blankBlack = new L.TileLayer('@include_img:images/basemap-blank-tile-black.png@', blankOpt);

  window.layerChooser.addBaseLayer(blankWhite, 'Blank Map (White)', { isDark: false });
  window.layerChooser.addBaseLayer(blankBlack, 'Blank Map (Black)', { isDark: true });
};

function setup() {
  mapTileBlank.addLayer();
}
