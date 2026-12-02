import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap } from './_leaflet.js';

/* global IITC */

/**
 * Boundary of the ornaments, as plugins see them: window.ornaments with its layers, the icon definitions plugins
 * set (ornament-icons.js), the prefixes and flags that hide ornaments, and the markers drawn for a portal.
 * Baseline: upstream.
 */

const { L, window: win } = realLeaflet();

before(async () => {
  await import('../../core/code/hooks.js');
  await import('../../core/code/utils.js');
  await import('../../core/code/options.js');
  await import('../../core/code/options_render.js');
  await import('../../core/code/options_window.js');
  await import('../../core/code/portal.js');
  await import('../../core/code/portal_marker.js');
  await import('../../core/code/ornaments.js');
});

const IMG = '//commondatastorage.googleapis.com/ingress.com/img/map_icons/marker_images/';

describe('boundary: window.ornaments', () => {
  let stubL;
  let saved;
  let map;
  let overlays;

  before(() => {
    stubL = globalThis.L;
    globalThis.L = L;
  });
  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    saved = { ornaments: { ...window.ornaments }, map: window.map, layerChooser: window.layerChooser, portals: window.portals };
    localStorage.clear();
    map = createMap(L, win);
    window.map = map;
    overlays = [];
    window.layerChooser = { addOverlay: (layer, name, options) => overlays.push([name, layer, options]) };
    window.portals = {};
    sinon.stub(IITC.portal.marker, 'scale').returns(1);
    window.ornaments.setup();
    window.ornaments.icon = {};
  });

  afterEach(async () => {
    // let the queued saves and redraws run before the state is put back
    await new Promise((resolve) => setTimeout(resolve));
    map.remove();
    for (const key of Object.keys(window.ornaments)) if (!(key in saved.ornaments)) delete window.ornaments[key];
    Object.assign(window.ornaments, saved.ornaments);
    window.map = saved.map;
    window.layerChooser = saved.layerChooser;
    window.portals = saved.portals;
    localStorage.clear();
    sinon.restore();
  });

  const portal = (guid, ornaments) => ({
    options: { guid, data: { ornaments } },
    getLatLng: () => L.latLng(36.1, 140.1),
  });
  const markersOf = (layer) => layer.getLayers();

  it('offers its settings and adds its layers to the layer chooser', () => {
    expect(window.ornaments).to.include({ OVERLAY_SIZE: 60, OVERLAY_OPACITY: 0.6 });
    expect(window.ornaments.excludedOrnaments).to.deep.equal([]);
    expect(window.ornaments.knownOrnaments).to.deep.equal({});
    expect(overlays.map(([name, , options]) => [name, options])).to.deep.equal([
      ['Ornaments', undefined],
      ['Excluded ornaments', { default: false }],
    ]);
    expect(overlays[0][1]).to.equal(window.ornaments.layers['Ornaments']);
    expect(overlays[1][1]).to.equal(window.ornaments.layers['Excluded ornaments']);
    expect(window.ornaments.layers['Ornaments']).to.be.an.instanceof(L.LayerGroup);
    for (const name of ['setup', 'createLayer', 'addPortal', 'removePortal', 'initOrnaments', 'load', 'save', 'reload', 'ornamentsOpt']) {
      expect(window.ornaments[name], name).to.be.a('function');
    }
  });

  it('draws the stock image of each ornament of a portal, centered and not interactive', () => {
    window.ornaments.addPortal(portal('p', ['ap1', 'peFRACK']));

    const markers = markersOf(window.ornaments.layers['Ornaments']);
    expect(markers).to.have.length(2);
    const [marker] = markers;
    expect(marker).to.be.an.instanceof(L.Marker);
    expect(marker.getLatLng()).to.include({ lat: 36.1, lng: 140.1 });
    expect(marker.options).to.include({ interactive: false, keyboard: false, opacity: 0.6, layer: window.ornaments.layers['Ornaments'] });
    expect(marker.options.icon).to.be.an.instanceof(L.Icon);
    expect(marker.options.icon.options).to.deep.include({ iconUrl: IMG + 'ap1.png', iconSize: [60, 60], iconAnchor: [30, 30], className: 'no-pointer-events' });
    expect(markers[1].options.icon.options.iconUrl).to.equal(IMG + 'peFRACK.png');
    expect(window.ornaments.knownOrnaments).to.deep.equal({ ap1: false, peFRACK: false });
  });

  it('sizes the ornaments with the portal markers', () => {
    IITC.portal.marker.scale.returns(0.5);
    window.ornaments.addPortal(portal('p', ['ap1']));
    expect(markersOf(window.ornaments.layers['Ornaments'])[0].options.icon.options).to.deep.include({ iconSize: [30, 30], iconAnchor: [15, 15] });
  });

  it('uses the icon definitions of plugins: image, offset, opacity, and a layer of its own', () => {
    window.ornaments.icon = {
      peTEST: { name: 'Test', layer: 'Test beacons', url: 'test.svg', offset: [0, 0.5], opacity: 1 },
      peNAMED: { name: 'Only a name' },
    };
    window.ornaments.addPortal(portal('p', ['peTEST', 'peNAMED']));

    const layer = window.ornaments.layers['Test beacons'];
    expect(overlays[2]).to.deep.equal(['Test beacons', layer, undefined]);
    const [marker] = markersOf(layer);
    expect(marker.options.opacity).to.equal(1);
    expect(marker.options.icon.options).to.deep.include({ iconUrl: 'test.svg', iconSize: [60, 60], iconAnchor: [30, 60] });
    expect(markersOf(window.ornaments.layers['Ornaments'])[0].options.icon.options.iconUrl).to.equal(IMG + 'peNAMED.png');

    // the layer is made once
    window.ornaments.addPortal(portal('q', ['peTEST']));
    expect(overlays).to.have.length(3);
    expect(markersOf(layer)).to.have.length(2);
  });

  it('puts the ornaments a prefix or a flag hides in the layer of excluded ornaments', () => {
    window.ornaments.excludedOrnaments = ['ap'];
    window.ornaments.knownOrnaments = { peFRACK: true };
    window.ornaments.addPortal(portal('p', ['ap2_v', 'peFRACK', 'peNIA']));

    const excluded = markersOf(window.ornaments.layers['Excluded ornaments']);
    expect(excluded.map((m) => m.options.icon.options.iconUrl)).to.deep.equal([IMG + 'ap2_v.png', IMG + 'peFRACK.png']);
    expect(excluded[0].options.layer).to.equal(window.ornaments.layers['Excluded ornaments']);
    expect(markersOf(window.ornaments.layers['Ornaments']).map((m) => m.options.icon.options.iconUrl)).to.deep.equal([IMG + 'peNIA.png']);
  });

  it('removes the ornaments of a portal, and replaces them when the portal is added again', () => {
    window.ornaments.addPortal(portal('p', ['ap1']));
    window.ornaments.addPortal(portal('p', ['ap2']));
    expect(markersOf(window.ornaments.layers['Ornaments']).map((m) => m.options.icon.options.iconUrl)).to.deep.equal([IMG + 'ap2.png']);

    window.ornaments.removePortal(portal('p'));
    expect(markersOf(window.ornaments.layers['Ornaments'])).to.have.length(0);
    window.ornaments.removePortal(portal('none'));
  });

  it('draws nothing for a portal without ornaments', () => {
    window.ornaments.addPortal(portal('p', []));
    window.ornaments.addPortal(portal('q', undefined));
    expect(markersOf(window.ornaments.layers['Ornaments'])).to.have.length(0);
  });

  it('redraws the ornaments of the portals on the map with reload', () => {
    const p = portal('p', ['ap1']);
    window.portals = { p };
    window.ornaments.addPortal(p);

    window.ornaments.excludedOrnaments = ['ap'];
    window.ornaments.reload();

    expect(markersOf(window.ornaments.layers['Ornaments'])).to.have.length(0);
    expect(markersOf(window.ornaments.layers['Excluded ornaments'])).to.have.length(1);
  });

  it('makes a layer with createLayer, added to the layer chooser', () => {
    window.ornaments.createLayer('Mine');
    expect(window.ornaments.layers['Mine']).to.be.an.instanceof(L.LayerGroup);
    expect(overlays[2]).to.deep.equal(['Mine', window.ornaments.layers['Mine'], undefined]);
  });
});
