import { existsSync, readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { transform } from 'esbuild';
import { realLeaflet } from '../boundary/_leaflet.js';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
// setup is not on window: the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/wayfarer-range.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const { setup } = new Function(`${code}\nreturn { setup };`)();

const wayfarer = window.plugin.wayfarerrange;
const { L: realL } = realLeaflet();

describe('wayfarer-range', () => {
  let stubL;
  let replaced;
  let hooks;
  let zoom;

  const label = (name) => [...document.querySelectorAll('.leaflet-control-layers-list label')].find((el) => el.textContent.includes(name));

  before(() => {
    stubL = globalThis.L;
    globalThis.L = realL;
  });

  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    replaced = { map: window.map, portals: window.portals, addHook: window.addHook, layerChooser: window.layerChooser, drawTools: window.plugin.drawTools };
    hooks = {};
    zoom = 17;
    window.map = { getZoom: () => zoom, on: sinon.spy() };
    window.portals = {};
    window.addHook = (event, callback) => (hooks[event] = callback);
    window.layerChooser = { addOverlay: sinon.spy() };
    wayfarer.portalLayers = {};
    wayfarer.markerLayers = {};
    delete window.plugin.drawTools;
    document.body.innerHTML =
      '<div class="leaflet-control-layers-list">' +
      '<label><span>Wayfarer range</span></label><label class="disabled"><span>Other</span></label>' +
      '<div><span>Wayfarer range</span></div></div>' +
      '<label><span>Wayfarer range</span></label>';
  });

  afterEach(() => {
    Object.assign(window, replaced);
    if (replaced.drawTools) window.plugin.drawTools = replaced.drawTools;
    else delete window.plugin.drawTools;
    sinon.restore();
  });

  it('shows the circles only from zoom 16, and greys out its entry in the layer chooser below', () => {
    // browsers refuse jQuery's ':contains', which jQuery then matches itself; jsdom takes it, and matches nothing
    const win = document.defaultView;
    for (const proto of [win.Document.prototype, win.Element.prototype]) {
      const querySelectorAll = proto.querySelectorAll;
      sinon.stub(proto, 'querySelectorAll').callsFake(function (selector) {
        if (selector.includes(':contains')) throw new win.DOMException(`'${selector}' is not a valid selector`, 'SyntaxError');
        return querySelectorAll.call(this, selector);
      });
    }
    setup();
    const { wayfarerLayerHolderGroup: holder, wayfarerCircleHolderGroup: circles } = wayfarer;
    expect(window.layerChooser.addOverlay.calledOnceWith(holder, 'Wayfarer range')).to.be.true;
    expect(window.map.on.calledOnceWith('zoomend', wayfarer.showOrHide)).to.be.true;
    expect(holder.hasLayer(circles)).to.be.true;

    zoom = 15;
    wayfarer.showOrHide();
    expect(holder.hasLayer(circles)).to.be.false;
    expect(label('Wayfarer range').className).to.equal('disabled');
    expect(label('Wayfarer range').getAttribute('data-popover')).to.equal('Zoom in to show those.');
    expect(document.body.lastElementChild.className).to.equal('');
    expect(document.querySelector('.leaflet-control-layers-list div').hasAttribute('class')).to.be.false;

    zoom = 16;
    wayfarer.showOrHide();
    expect(holder.hasLayer(circles)).to.be.true;
    expect(label('Wayfarer range').className).to.equal('');
    expect(label('Wayfarer range').hasAttribute('data-popover')).to.be.false;
    expect(label('Other').className).to.equal('disabled');
  });

  it('draws a circle of 20m around each portal shown', () => {
    setup();
    const portal = realL.circleMarker([1, 2], { guid: 'p', team: 1 });
    window.portals.p = portal;
    hooks.portalAdded({ portal });

    portal.fire('add');
    const circle = wayfarer.portalLayers.p;
    expect(circle).to.be.instanceOf(realL.Circle);
    expect(circle.getRadius()).to.equal(20);
    expect(circle.getLatLng().equals([1, 2])).to.be.true;
    expect(circle.options).to.deep.include({ color: 'orange', fillOpacity: 0.4, interactive: false, dashArray: [10, 6] });
    expect(wayfarer.wayfarerCircleHolderGroup.hasLayer(circle)).to.be.true;

    portal.fire('remove');
    expect(wayfarer.portalLayers).to.be.empty;
    expect(wayfarer.wayfarerCircleHolderGroup.getLayers()).to.be.empty;
  });

  describe('with draw tools', () => {
    let drawnItems;

    beforeEach(() => {
      drawnItems = realL.featureGroup();
      window.plugin.drawTools = { drawnItems };
    });

    it('draws a circle around the markers drawn before, and follows them', () => {
      const marker = realL.marker([1, 2]).addTo(drawnItems);
      realL.polyline([]).addTo(drawnItems);
      setup();

      const id = realL.stamp(marker);
      expect(Object.keys(wayfarer.markerLayers)).to.deep.equal([String(id)]);
      marker.setLatLng([3, 4]);
      marker.fire('drag');
      expect(wayfarer.markerLayers[id].getLatLng().equals([3, 4])).to.be.true;

      marker.fire('remove');
      expect(wayfarer.markerLayers).to.be.empty;
    });

    it('follows the markers drawn, deleted and snapped', () => {
      setup();
      const marker = realL.marker([1, 2]).addTo(drawnItems);
      hooks.pluginDrawTools({ event: 'layerCreated', layer: marker });
      hooks.pluginDrawTools({ event: 'layerCreated', layer: realL.polyline([]) });
      const id = realL.stamp(marker);
      const first = wayfarer.markerLayers[id];
      expect(first).to.be.instanceOf(realL.Circle);
      expect(Object.keys(wayfarer.markerLayers)).to.have.length(1);

      hooks.pluginDrawTools({ event: 'import' });
      expect(wayfarer.markerLayers[id]).to.equal(first);

      hooks.pluginDrawTools({ event: 'layersSnappedToPortals' });
      expect(wayfarer.markerLayers[id]).to.not.equal(first);
      expect(wayfarer.wayfarerCircleHolderGroup.hasLayer(first)).to.be.false;

      drawnItems.clearLayers();
      wayfarer.markerLayers[id] = first;
      wayfarer.wayfarerCircleHolderGroup.addLayer(first);
      hooks.pluginDrawTools({ event: 'layersDeleted' });
      expect(wayfarer.markerLayers).to.be.empty;
    });
  });
});
