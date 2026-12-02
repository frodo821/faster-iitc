import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap } from './_leaflet.js';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of the layer chooser: window.LayerChooser, the control plugins add their base layers and overlays to
 * through window.layerChooser, the state it keeps in localStorage, the `longclick` event of its labels, the
 * `baseLayerChanged` hook, and the deprecated window functions around it.
 *
 * Real Leaflet runs here, in a DOM of its own. Baseline: upstream (see ./deviations.js).
 */

const { L, window: win } = realLeaflet();

const OVERLAYS_KEY = 'ingress.intelmap.layergroupdisplayed';
const BASE_KEY = 'iitc-base-map';

let LayerChooser;

describe('boundary: LayerChooser', () => {
  let stub;
  let map;

  before(async () => {
    stub = { L: globalThis.L, HTMLElement: globalThis.HTMLElement, map: window.map, layerChooser: window.layerChooser, runHooks: window.runHooks };
    globalThis.L = L;
    globalThis.HTMLElement = win.HTMLElement;
    await import('../../core/code/layerchooser.js');
    LayerChooser = window.LayerChooser;
  });

  after(() => {
    globalThis.L = stub.L;
    globalThis.HTMLElement = stub.HTMLElement;
    Object.assign(window, { map: stub.map, layerChooser: stub.layerChooser, runHooks: stub.runHooks });
  });

  beforeEach(() => {
    localStorage.removeItem(OVERLAYS_KEY);
    localStorage.removeItem(BASE_KEY);
    map = createMap(L, win);
    window.map = map;
  });

  afterEach(() => {
    sinon.restore();
    map.remove();
  });

  const names = (chooser) => chooser._layers.map((data) => data.name);
  // as IITC.map.setup creates it
  const create = (baseLayers = {}, overlays = {}) => new LayerChooser(baseLayers, overlays, { map }).addTo(map);
  const layer = () => L.layerGroup();

  describe('the class', () => {
    it('is a Leaflet class extending L.Control.Layers, open to extend and include', () => {
      const chooser = new LayerChooser({}, {});
      expect(chooser).to.be.instanceOf(L.Control.Layers);
      expect(LayerChooser.extend).to.be.a('function');
      expect(LayerChooser.include).to.be.a('function');
      expect(LayerChooser.addInitHook).to.be.a('function');
      expect(LayerChooser.prototype.options.sortLayers).to.be.true;
    });

    it('keeps the methods plugins call on its prototype', () => {
      for (const name of [
        'addBaseLayer',
        'addOverlay',
        'removeLayer',
        'layerInfo',
        'getLayer',
        'showLayer',
        'setLabel',
        'getLayers',
        'notifyBaseLayerChange',
      ]) {
        expect(LayerChooser.prototype[name], name).to.be.a('function');
      }
    });
  });

  describe('adding layers', () => {
    it('returns itself from addBaseLayer and addOverlay', () => {
      const chooser = create();
      expect(chooser.addBaseLayer(layer(), 'Base')).to.equal(chooser);
      expect(chooser.addOverlay(layer(), 'Overlay')).to.equal(chooser);
    });

    it('shows overlays without a recorded state as their `default` says, on by default', () => {
      const a = layer();
      const b = layer();
      const chooser = create({}, { A: a });
      chooser.addOverlay(b, 'B', { default: false });
      expect(map.hasLayer(a)).to.be.true;
      expect(map.hasLayer(b)).to.be.false;
    });

    it('shows overlays as last recorded, and as `enable` says when given', () => {
      localStorage[OVERLAYS_KEY] = JSON.stringify({ A: false, B: true });
      const [a, b, c] = [layer(), layer(), layer()];
      const chooser = create({}, { A: a });
      chooser.addOverlay(b, 'B', { default: false });
      chooser.addOverlay(c, 'C', { enable: false });
      expect(map.hasLayer(a)).to.be.false;
      expect(map.hasLayer(b)).to.be.true;
      expect(map.hasLayer(c)).to.be.false;
    });

    it('records the state of overlays in localStorage, read through window.overlayStatus and window.isLayerGroupDisplayed', () => {
      const a = layer();
      create({}, { A: a });
      map.removeLayer(a);
      expect(JSON.parse(localStorage[OVERLAYS_KEY])).to.deep.equal({ A: false });
      expect(window.overlayStatus).to.deep.equal({ A: false });
      expect(window.isLayerGroupDisplayed('A', true)).to.be.false;
      expect(window.isLayerGroupDisplayed('unknown', true)).to.be.true;
      map.addLayer(a);
      expect(JSON.parse(localStorage[OVERLAYS_KEY])).to.deep.equal({ A: true });
    });

    it('does not record overlays that are not persistent', () => {
      const chooser = create();
      const a = layer();
      chooser.addOverlay(a, 'A', { persistent: false });
      expect(map.hasLayer(a)).to.be.true;
      map.removeLayer(a);
      expect(localStorage[OVERLAYS_KEY]).to.be.undefined;
    });

    it('records the base layer shown in iitc-base-map, and reads it back as lastBaseLayerName', () => {
      const [one, two] = [L.tileLayer(''), L.tileLayer('')];
      create({ One: one, Two: two });
      map.addLayer(two);
      expect(localStorage[BASE_KEY]).to.equal('Two');
      expect(new LayerChooser({}, {}).lastBaseLayerName).to.equal('Two');
    });

    it('shows the recorded base layer when a plugin adds it late', () => {
      localStorage[BASE_KEY] = 'Late';
      const one = L.tileLayer('');
      const chooser = create({ One: one });
      map.addLayer(one);
      const late = L.tileLayer('');
      chooser.addBaseLayer(late, 'Late');
      expect(map.hasLayer(late)).to.be.true;
      expect(map.hasLayer(one)).to.be.false;
    });

    it('keeps the order layers were added in, or the sortPriority given', () => {
      const chooser = create({ B1: layer() }, { O1: layer(), O2: layer() });
      chooser._lastPriority = 1000; // as boot sets it for plugins
      chooser.addOverlay(layer(), 'O3');
      chooser.addOverlay(layer(), 'First', { sortPriority: -5000 });
      expect(names(chooser)).to.deep.equal(['First', 'B1', 'O1', 'O2', 'O3']);
      expect(chooser.layerInfo('O3').sortPriority).to.equal(1010);
    });
  });

  describe('finding layers', () => {
    it('finds the info and layer by name, by layer, by label element, and by label', () => {
      const a = layer();
      const chooser = create({}, { A: a });
      const info = chooser.layerInfo('A');
      expect(info).to.include({ layer: a, name: 'A', overlay: true, persistent: true, default: true });
      expect(chooser.layerInfo(a)).to.equal(info);
      expect(chooser.layerInfo(info.labelEl)).to.equal(info);
      expect(info.labelEl.tagName).to.equal('LABEL');
      chooser.setLabel('A', 'Label A');
      expect(chooser.layerInfo('Label A')).to.equal(info);
      expect(chooser.getLayer('A')).to.equal(a);
      expect(chooser.getLayer('none')).to.be.undefined;
    });

    it('lists the layers, active or not, with their labels stripped of html (deprecated getLayers)', () => {
      const [base, a, b] = [L.tileLayer(''), layer(), layer()];
      const chooser = create({ Base: base }, { A: a, B: b });
      map.addLayer(base);
      map.removeLayer(b);
      chooser.setLabel('A', '<b>A</b> label');
      expect(chooser.getLayers()).to.deep.equal({
        baseLayers: [{ layerId: 0, name: 'Base', active: true }],
        overlayLayers: [
          { layerId: 1, name: 'A label', active: true },
          { layerId: 2, name: 'B', active: false },
        ],
      });
    });
  });

  describe('removing layers', () => {
    it('removes a layer from the control and the map, and stops recording it', () => {
      const a = layer();
      const chooser = create({}, { A: a });
      expect(chooser.removeLayer(a)).to.equal(chooser);
      expect(chooser.getLayer('A')).to.be.undefined;
      expect(map.hasLayer(a)).to.be.false;
      // the state recorded before stays
      map.addLayer(a);
      map.removeLayer(a);
      expect(JSON.parse(localStorage[OVERLAYS_KEY])).to.deep.equal({ A: true });
    });

    it('leaves the layer on the map with keepOnMap', () => {
      const a = layer();
      const chooser = create({}, { A: a });
      chooser.removeLayer(a, { keepOnMap: true });
      expect(chooser.getLayer(a)).to.be.undefined;
      expect(map.hasLayer(a)).to.be.true;
    });

    it('keeps the name and order of a layer added again', () => {
      const a = layer();
      const chooser = create({}, { A: a, B: layer() });
      const priority = chooser.layerInfo('A').sortPriority;
      chooser.removeLayer(a);
      chooser.addOverlay(a, 'ignored');
      expect(chooser.layerInfo(a)).to.include({ name: 'A', sortPriority: priority });
      expect(names(chooser)).to.deep.equal(['A', 'B']);
    });

    it('goes through window.layerChooser in the deprecated addLayerGroup and removeLayerGroup', () => {
      window.layerChooser = create();
      const a = layer();
      window.addLayerGroup('A', a, false);
      expect(window.layerChooser.layerInfo('A')).to.include({ layer: a, default: false });
      expect(map.hasLayer(a)).to.be.false;
      window.removeLayerGroup(a);
      expect(window.layerChooser.getLayer('A')).to.be.undefined;
    });
  });

  describe('showing layers', () => {
    it('shows a base layer alone, and an overlay beside the others', () => {
      const [one, two, a] = [L.tileLayer(''), L.tileLayer(''), layer()];
      const chooser = create({ One: one, Two: two }, { A: a });
      map.addLayer(one);
      expect(chooser.showLayer('Two')).to.equal(chooser);
      expect(map.hasLayer(two)).to.be.true;
      expect(map.hasLayer(one)).to.be.false;
      chooser.showLayer(a, false);
      expect(map.hasLayer(a)).to.be.false;
      chooser.showLayer(a);
      expect(map.hasLayer(a)).to.be.true;
      expect(map.hasLayer(two)).to.be.true;
    });

    it('reports the active base layer to the baseLayerChanged hook, dark unless marked otherwise', () => {
      const runHooks = (window.runHooks = sinon.spy());
      const [dark, light] = [L.tileLayer(''), L.tileLayer('', { isDark: false })];
      const chooser = create({ Dark: dark, Light: light });
      chooser.notifyBaseLayerChange();
      expect(runHooks.called).to.be.false;
      map.addLayer(dark);
      chooser.notifyBaseLayerChange();
      expect(runHooks.lastCall.args).to.deep.equal(['baseLayerChanged', { name: 'Dark', layer: dark, isDark: true }]);
      chooser.showLayer('Light');
      chooser.notifyBaseLayerChange();
      expect(runHooks.lastCall.args).to.deep.equal(['baseLayerChanged', { name: 'Light', layer: light, isDark: false }]);
    });

    it('takes isDark from addBaseLayer over the options of the layer', () => {
      const runHooks = (window.runHooks = sinon.spy());
      const chooser = create();
      const base = L.tileLayer('', { isDark: true });
      chooser.addBaseLayer(base, 'Base', { isDark: false });
      map.addLayer(base);
      chooser.notifyBaseLayerChange();
      expect(runHooks.lastCall.args[1].isDark).to.be.false;
    });
  });

  describe('labels', () => {
    it('sets the label shown, and returns itself', () => {
      const chooser = create({}, { A: layer() });
      expect(chooser.setLabel('A', 'Label <i>A</i>')).to.equal(chooser);
      const info = chooser.layerInfo('A');
      expect(info.label).to.equal('Label <i>A</i>');
      expect(info.labelEl.textContent).to.contain('Label A');
    });

    it('fires longclick on the layer of a label held down (taphold), then shows that overlay alone', () => {
      const [a, b, c] = [layer(), layer(), layer()];
      const chooser = create({}, { A: a, B: b, C: c });
      const longclick = sinon.spy();
      a.on('longclick', longclick);

      $(chooser.layerInfo('A').labelEl).trigger('taphold');

      expect(longclick.calledOnce).to.be.true;
      const event = longclick.firstCall.args[0];
      expect(event.control).to.equal(chooser);
      expect(event.data).to.equal(chooser.layerInfo('A'));
      expect(event.originalEvent.type).to.equal('taphold');
      expect(event.preventDefault).to.be.a('function');
      expect([a, b, c].map((l) => map.hasLayer(l))).to.deep.equal([true, false, false]);

      // held down again, the only overlay shown: all the default ones come back
      $(chooser.layerInfo('A').labelEl).trigger('taphold');
      expect([a, b, c].map((l) => map.hasLayer(l))).to.deep.equal([true, true, true]);
    });

    it('leaves the overlays alone when the longclick handler prevents the default', () => {
      const [a, b] = [layer(), layer()];
      const chooser = create({}, { A: a, B: b });
      a.on('longclick', (e) => e.preventDefault());
      $(chooser.layerInfo('A').labelEl).trigger('taphold');
      expect([a, b].map((l) => map.hasLayer(l))).to.deep.equal([true, true]);
    });

    it('takes a click with a modifier key for a long click, and a plain click not', () => {
      const a = layer();
      const chooser = create({}, { A: a });
      const longclick = sinon.spy();
      a.on('longclick', longclick);
      const label = chooser.layerInfo('A').labelEl;
      // no activation of the checkbox: Leaflet would rebuild the list under the event
      label.addEventListener('click', (e) => e.preventDefault());

      label.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(longclick.called).to.be.false;

      label.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
      expect(longclick.calledOnce).to.be.true;
      expect(longclick.firstCall.args[0].originalEvent.ctrlKey).to.be.true;
    });
  });
});
