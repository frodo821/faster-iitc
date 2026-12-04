import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap } from '../boundary/_leaflet.js';
import { clusteredPortals, asWindowPortals, namesOfUpstream } from './_label-overlap.js';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/portal-names.js');

const portalNames = window.plugin.portalNames;
const { L: realL, window: win } = realLeaflet();

describe('portal-names', () => {
  let stubL;
  let replaced;
  let map;

  // a portal marker on the map, `dx` and `dy` pixels from the center at zoom 15
  const addPortal = (guid, title, dx, dy, { onMap = true } = {}) => {
    const center = map.project(map.getCenter());
    const latlng = map.unproject(center.add([dx, dy]));
    const marker = realL.circleMarker(latlng, { guid, data: { title } });
    if (onMap) marker.addTo(map);
    window.portals[guid] = marker;
    return marker;
  };
  const labelled = () => Object.keys(portalNames.labelLayers).sort();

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
    portalNames.labelLayers = {};
    portalNames.labelLayerGroup = realL.layerGroup().addTo(map);
  });

  afterEach(() => {
    Object.assign(window, replaced);
    map.remove();
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  it('adds the style of the labels', () => {
    portalNames.setupCSS();
    const style = document.head.querySelector('style');
    expect(style.type).to.equal('text/css');
    expect(style.textContent).to.equal(
      '.plugin-portal-names{color:#FFFFBB;font-size:11px;line-height:12px;text-align:center;padding: 2px;overflow:hidden;' +
        'display: -webkit-box;-webkit-line-clamp: 2;-webkit-box-orient: vertical;' +
        'text-shadow: 0 0 1px black, 0 0 1em black, 0 0 0.2em black;pointer-events:none;}'
    );
  });

  it('labels a portal with its name, as a marker that takes no pointer events, once', () => {
    addPortal('a', 'A <b>name</b>', 0, 0);
    portalNames.addLabel('a', realL.latLng(1, 2));

    const label = portalNames.labelLayers.a;
    expect(label).to.be.instanceOf(realL.Marker);
    expect(portalNames.labelLayerGroup.hasLayer(label)).to.be.true;
    expect(label.options).to.include({ guid: 'a', interactive: false });
    expect(label.options.icon).to.be.instanceOf(realL.DivIcon);
    expect(label.options.icon.options).to.deep.include({
      className: 'plugin-portal-names',
      iconAnchor: [40, 0],
      iconSize: [80, 23],
      html: 'A <b>name</b>',
    });

    portalNames.addLabel('a', realL.latLng(3, 4));
    expect(portalNames.labelLayers.a).to.equal(label);
    expect(label.getLatLng().lat).to.equal(1);

    addPortal('b', 'B', 0, 0);
    portalNames.addLabel('b', realL.latLng(3, 4));
    portalNames.clearAllPortalLabels();
    expect(labelled()).to.be.empty;
    expect(portalNames.labelLayerGroup.getLayers()).to.be.empty;
  });

  it('labels the portals on the map that have a name', () => {
    addPortal('a', 'A', 0, 0);
    addPortal('b', 'B', 200, 0);
    addPortal('off', 'Off', -200, 0, { onMap: false });
    addPortal('placeholder', '', 0, 100);

    portalNames.updatePortalLabels();
    expect(labelled()).to.deep.equal(['a', 'b']);
    expect(portalNames.labelLayers.a.getLatLng().equals(window.portals.a.getLatLng())).to.be.true;
  });

  it('labels no portal whose name would cover another portal', () => {
    // the label of a portal covers 80px either side of it, and 23px below: a, b and c each have another portal there
    addPortal('a', 'A', 0, 0);
    addPortal('b', 'B', 10, 20);
    addPortal('c', 'C', 85, 20);
    addPortal('apart', 'Apart', 0, 300);
    addPortal('left', 'Left', -400, 0);
    addPortal('right', 'Right', -319, 0);

    portalNames.updatePortalLabels();
    expect(labelled()).to.deep.equal(['apart', 'left', 'right']);
  });

  it('removes the labels no longer wanted, and does nothing while the layer is off', () => {
    addPortal('a', 'A', 0, 0);
    addPortal('b', 'B', 200, 0);
    portalNames.updatePortalLabels();
    window.portals.b.remove();

    map.removeLayer(portalNames.labelLayerGroup);
    portalNames.updatePortalLabels();
    expect(labelled()).to.deep.equal(['a', 'b']);

    map.addLayer(portalNames.labelLayerGroup);
    portalNames.updatePortalLabels();
    expect(labelled()).to.deep.equal(['a']);
  });

  it("names the portals upstream names, in clusters as dense as a city's", () => {
    const portals = clusteredPortals();
    Object.assign(window, asWindowPortals(portals));
    sinon.replace(portalNames, 'addLabel', (guid) => (portalNames.labelLayers[guid] = true));
    portalNames.updatePortalLabels();
    const expected = namesOfUpstream(portals, portalNames.NAME_WIDTH, portalNames.NAME_HEIGHT);
    expect(expected.length).to.be.within(20, 200);
    expect(labelled()).to.deep.equal(expected.sort());
  });

  it('updates once after a delay, however often asked', () => {
    const clock = sinon.useFakeTimers();
    try {
      const update = sinon.stub(portalNames, 'updatePortalLabels');
      portalNames.delayedUpdatePortalLabels(0.5);
      portalNames.delayedUpdatePortalLabels(3);
      clock.tick(499);
      expect(update.called).to.be.false;
      clock.tick(1);
      expect(update.calledOnce).to.be.true;
      expect(portalNames.timer).to.be.undefined;
    } finally {
      clock.restore();
    }
  });
});
