import { describe, it, before, after, beforeEach } from 'mocha';
import { expect } from 'chai';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the map data tiles, as plugins use them: whether the data of the current view has portals
 * (`IITC.map.tiles.getDataZoomParameters()`, with no zoom, follows the map), the parameters of the stock tile
 * grid, and the tile ids of positions.
 * Baseline: upstream (see ./deviations.js).
 */

before(async () => {
  await import('../../core/code/map.js');
  await import('../../core/code/map_tiles.js');
});

// the parameters of the stock intel site, as extract_niantic_parameters finds them
const STOCK = {
  ZOOM_TO_LEVEL: [8, 8, 8, 8, 7, 7, 7, 6, 6, 5, 4, 4, 3, 2, 2, 1, 1],
  TILES_PER_EDGE: [1, 1, 1, 40, 40, 80, 80, 320, 1000, 2000, 2000, 4000, 8000, 16000, 16000, 32000],
};

describe('boundary: map data tiles', () => {
  let saved;
  let zoom;

  before(() => {
    saved = { niantic_params: window.niantic_params, map: window.map, MIN_ZOOM: window.MIN_ZOOM, dialog: window.dialog };
  });
  after(() => {
    Object.assign(window, saved);
  });
  beforeEach(() => {
    window.niantic_params = { ...STOCK };
    window.MIN_ZOOM = 3;
    window.dialog = () => {
      throw new Error('no warning expected with the stock parameters');
    };
    window.map = { getZoom: () => zoom };
    IITC.map.tiles.setupParams();
  });

  it('has portals in the data of a close view, and none in that of a far one', () => {
    for (zoom of [15, 17, 21]) expect(IITC.map.tiles.getDataZoomParameters().hasPortals, `zoom ${zoom}`).to.be.true;
    for (zoom of [3, 8, 13]) expect(IITC.map.tiles.getDataZoomParameters().hasPortals, `zoom ${zoom}`).to.be.false;
  });

  it('follows the map zoom without a zoom, and takes the one given', () => {
    zoom = 17;
    expect(IITC.map.tiles.getDataZoomParameters()).to.deep.equal(IITC.map.tiles.getDataZoomParameters(17));
    expect(IITC.map.tiles.getDataZoomParameters(10).hasPortals).to.be.false;
  });

  it('fetches the data of map zooms beyond the stock ones at the stock maximum', () => {
    expect(IITC.map.tiles.getDataZoomForMapZoom(22)).to.equal(IITC.map.tiles.getDataZoomForMapZoom(21));
    expect(IITC.map.tiles.getDataZoomParameters(22)).to.deep.equal(IITC.map.tiles.getDataZoomParameters(21));
  });

  it('names the data tile of a position with zoom, x, y and the stock suffix', () => {
    const params = IITC.map.tiles.getMapZoomParameters(15);
    const x = IITC.map.tiles.lngToTile(140.1, params);
    const y = IITC.map.tiles.latToTile(36.1, params);
    expect(params).to.include({ zoom: 15, tilesPerEdge: 32000, level: 0, minLinkLength: 0, hasPortals: true });
    expect(IITC.map.tiles.pointToTileId(params, x, y)).to.equal(`15_${x}_${y}_0_8_100`);
    expect(IITC.map.tiles.tileToLng(x, params)).to.be.at.most(140.1);
    expect(IITC.map.tiles.tileToLng(x + 1, params)).to.be.above(140.1);
    expect(IITC.map.tiles.tileToLat(y, params)).to.be.at.least(36.1);
    expect(IITC.map.tiles.tileToLat(y + 1, params)).to.be.below(36.1);
  });

  it('keeps the stock parameters, and the link lengths of each zoom, in the params', () => {
    expect(IITC.map.tiles.params.TILES_PER_EDGE).to.deep.equal(STOCK.TILES_PER_EDGE);
    expect(IITC.map.tiles.params.ZOOM_TO_LEVEL).to.deep.equal(STOCK.ZOOM_TO_LEVEL.slice(0, 15));
    expect(IITC.map.tiles.params.ZOOM_TO_LINK_LENGTH).to.have.length(15);
    expect(window.TILE_PARAMS).to.equal(IITC.map.tiles.params);
  });
});
