import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap } from '../boundary/_leaflet.js';
import { clusteredPortals, asWindowPortals, levelsOfUpstream } from './_label-overlap.js';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/portal-level-numbers.js');

const levelNumbers = window.plugin.portalLevelNumbers;
const { L: realL, window: win } = realLeaflet();

describe('portal-level-numbers', () => {
  let stubL;
  let replaced;
  let map;

  // a portal marker on the map, `dx` and `dy` pixels from the center at zoom 15
  const addPortal = (guid, level, dx, dy, { onMap = true, placeholder = false } = {}) => {
    const center = map.project(map.getCenter());
    const latlng = map.unproject(center.add([dx, dy]));
    const marker = realL.circleMarker(latlng, { guid, level, data: placeholder ? {} : { level } });
    if (onMap) marker.addTo(map);
    window.portals[guid] = marker;
    return marker;
  };
  const labelled = () => Object.keys(levelNumbers.levelLayers).sort();

  before(() => {
    stubL = globalThis.L;
    globalThis.L = realL;
  });

  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    replaced = { map: window.map, portals: window.portals, addHook: window.addHook, layerChooser: window.layerChooser };
    map = createMap(realL, win);
    window.map = map;
    window.portals = {};
    window.addHook = sinon.spy();
    window.layerChooser = { addOverlay: sinon.spy() };
    levelNumbers.levelLayers = {};
    levelNumbers.levelLayerGroup = realL.layerGroup().addTo(map);
  });

  afterEach(() => {
    Object.assign(window, replaced);
    map.remove();
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  it('adds the style of the labels', () => {
    levelNumbers.setupCSS();
    const style = document.head.querySelector('style');
    expect(style.type).to.equal('text/css');
    expect(style.textContent).to.match(/^\.plugin-portal-level-numbers \{\s+font-size: 10px;/);
    expect(style.textContent).to.include('-webkit-text-size-adjust:none;');
  });

  it('labels a portal with its level, as a marker that takes no pointer events', () => {
    addPortal('a', 7, 0, 0);
    levelNumbers.addLabel('a', realL.latLng(1, 2));

    const label = levelNumbers.levelLayers.a;
    expect(label).to.be.instanceOf(realL.Marker);
    expect(levelNumbers.levelLayerGroup.hasLayer(label)).to.be.true;
    expect(label.options).to.include({ guid: 'a', interactive: false });
    expect(label.options.icon).to.be.instanceOf(realL.DivIcon);
    expect(label.options.icon.options).to.deep.include({ className: 'plugin-portal-level-numbers', iconSize: [12, 12], html: 7 });

    levelNumbers.addLabel('a', realL.latLng(1, 2));
    expect(levelNumbers.levelLayerGroup.getLayers()).to.have.length(1);
    levelNumbers.removeLabel('a');
    expect(labelled()).to.be.empty;
    expect(levelNumbers.levelLayerGroup.getLayers()).to.be.empty;
  });

  it('labels the portals on the map that have a level', () => {
    addPortal('a', 3, 0, 0);
    addPortal('b', 4, 100, 0);
    addPortal('off', 5, -100, 0, { onMap: false });
    addPortal('placeholder', 0, 0, 100, { placeholder: true });

    levelNumbers.updatePortalLabels();
    expect(labelled()).to.deep.equal(['a', 'b']);
    expect(levelNumbers.levelLayers.a.getLatLng().equals(window.portals.a.getLatLng())).to.be.true;
  });

  it('keeps the higher level of portals too close to label both, and the later one on a tie', () => {
    addPortal('low', 3, 0, 0);
    addPortal('high', 8, 10, 5);
    addPortal('tie1', 5, 200, 0);
    addPortal('tie2', 5, 205, 0);
    addPortal('apart', 1, 0, 200);

    levelNumbers.updatePortalLabels();
    expect(labelled()).to.deep.equal(['apart', 'high', 'tie2']);
  });

  for (const mobile of [false, true]) {
    it(`labels the portals upstream labels, in clusters as dense as a city's${mobile ? ', on mobile' : ''}`, () => {
      const portals = clusteredPortals();
      Object.assign(window, asWindowPortals(portals));
      sinon.replace(levelNumbers, 'addLabel', (guid) => (levelNumbers.levelLayers[guid] = true));
      const wasMobile = realL.Browser.mobile;
      realL.Browser.mobile = mobile;
      try {
        levelNumbers.updatePortalLabels();
      } finally {
        realL.Browser.mobile = wasMobile;
      }
      const expected = levelsOfUpstream(portals, mobile ? 22.5 : 15);
      expect(expected.length).to.be.within(100, 1500);
      expect(labelled()).to.deep.equal(expected.sort());
    });
  }

  it('labels portals more than 15px apart either way', () => {
    addPortal('a', 3, 0, 0);
    addPortal('b', 3, 31, 0);
    addPortal('c', 3, 0, 300);
    addPortal('d', 3, 0, 316);
    levelNumbers.updatePortalLabels();
    expect(labelled()).to.deep.equal(['a', 'b', 'c', 'd']);
  });

  it('removes the labels no longer wanted, and does nothing while the layer is off', () => {
    addPortal('a', 3, 0, 0);
    addPortal('b', 4, 100, 0);
    levelNumbers.updatePortalLabels();
    window.portals.b.remove();

    map.removeLayer(levelNumbers.levelLayerGroup);
    levelNumbers.updatePortalLabels();
    expect(labelled()).to.deep.equal(['a', 'b']);

    map.addLayer(levelNumbers.levelLayerGroup);
    levelNumbers.updatePortalLabels();
    expect(labelled()).to.deep.equal(['a']);
  });

  it('updates once after a delay, however often asked', () => {
    const clock = sinon.useFakeTimers();
    try {
      const update = sinon.stub(levelNumbers, 'updatePortalLabels');
      levelNumbers.delayedUpdatePortalLabels(0.5);
      levelNumbers.delayedUpdatePortalLabels(3);
      clock.tick(499);
      expect(update.called).to.be.false;
      clock.tick(1);
      expect(update.calledOnce).to.be.true;
      expect(levelNumbers.timer).to.be.undefined;
    } finally {
      clock.restore();
    }
  });
});
