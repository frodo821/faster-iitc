import { existsSync, readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { JSDOM } from 'jsdom';
import { transform } from 'esbuild';
import { createMap } from '../boundary/_leaflet.js';

/* eslint-disable no-unused-expressions */

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// a Leaflet of its own, as setup adds L.Icon.Web and the file layer control to it for good
const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
const win = dom.window;
win.eval(read('../../core/external/leaflet-src.js'));
const ownL = win.L;
// the marker pin of core
ownL.DivIcon.ColoredSvg = ownL.DivIcon.extend({
  initialize: function (color, options) {
    ownL.DivIcon.prototype.initialize.call(this, options);
    this.color = color;
  },
});

window.plugin = window.plugin || {};
// setup is not on window: the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled,
// and the libraries the build includes in it
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/overlay-kml.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const included = code.replace(/(["'])@include_raw:(external\/[\w.]+)@\1;/g, (_, quote, path) => read(`../../plugins/${path}`));
expect(included).to.include('var toGeoJSON = (function');
const { setup } = new Function(`${included}\nreturn { setup };`)();

const overlayKML = window.plugin.overlayKML;

const KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark><name>Spot</name><description>A &lt;b&gt;spot&lt;/b&gt;</description><Point><coordinates>140.1,36.1,0</coordinates></Point></Placemark>
  <Placemark><name>Path</name><LineString><coordinates>140.1,36.1,0 140.2,36.2,0</coordinates></LineString></Placemark>
</Document></kml>`;

describe('overlay-kml', () => {
  let stubL;

  before(() => {
    stubL = globalThis.L;
    globalThis.L = ownL;
  });

  after(() => {
    globalThis.L = stubL;
  });

  describe('simplestyle', () => {
    it('gives the style of the properties, or the defaults, to lines and areas', () => {
      expect(overlayKML.simpleStyle({ geometry: { type: 'Polygon' } })).to.deep.equal({
        color: '#555555',
        opacity: 1,
        weight: 2,
        fillColor: '#555555',
        fillOpacity: 0.5,
      });
      const line = { geometry: { type: 'LineString' }, properties: { stroke: '#f00', 'stroke-width': 5, 'fill-opacity': 0, other: 1 } };
      expect(overlayKML.simpleStyle(line)).to.deep.equal({ color: '#f00', opacity: 1, weight: 5, fillColor: '#555555', fillOpacity: 0 });
    });

    it('gives points their marker color', () => {
      expect(overlayKML.simpleStyle({ geometry: { type: 'Point' }, properties: {} })).to.deep.equal({ color: '#7e7e7e' });
      expect(overlayKML.simpleStyle({ geometry: { type: 'Point' }, properties: { 'marker-color': '#0f0' } })).to.deep.equal({ color: '#0f0' });
    });
  });

  describe('setup', () => {
    let map;
    let replaced;
    let clock;

    before(() => {
      // a global of browsers, that togeojson needs
      globalThis.XMLSerializer = win.XMLSerializer;
      replaced = { map: window.map, toGeoJSON: window.toGeoJSON, L: window.L, DOMParser: window.DOMParser, setTimeout: window.setTimeout };
      map = createMap(ownL, win);
      // the library finds Leaflet, the parser and the timers on window
      Object.assign(window, { map, L: ownL, DOMParser: win.DOMParser, setTimeout: (...args) => globalThis.setTimeout(...args) });
      setup();
    });

    after(() => {
      Object.assign(window, replaced);
      delete globalThis.XMLSerializer;
    });

    beforeEach(() => {
      replaced.dialog = window.dialog;
      replaced.layerChooser = window.layerChooser;
      window.dialog = sinon.spy();
      window.layerChooser = { addOverlay: sinon.spy() };
      clock = sinon.useFakeTimers();
    });

    afterEach(() => {
      clock.restore();
      window.dialog = replaced.dialog;
      window.layerChooser = replaced.layerChooser;
      overlayKML.lastLayer?.remove();
      delete overlayKML.lastLayer;
      sinon.restore();
    });

    it('adds the control to load files, with its label', () => {
      expect(window.toGeoJSON).to.have.property('kml').that.is.a('function');
      expect(ownL.Control.FileLayerLoad.LABEL).to.equal(overlayKML.label);
      const { control } = overlayKML;
      expect(control).to.be.instanceOf(ownL.Control.FileLayerLoad);
      expect(control._map).to.equal(map);
      expect(control.options).to.include({ fileSizeLimit: 4096, fitBounds: true, addToMap: true, layerOptions: overlayKML.layerOptions });
      expect(control.getContainer().querySelector('a > svg[viewBox="1 0 32 32"] > path')).to.exist;
    });

    it('shows a KML file loaded, with names as tooltips and descriptions as popups', () => {
      const fit = sinon.stub(map, 'fitBounds');
      overlayKML.control.loader.loadData(KML, 'places.kml');
      const layer = overlayKML.lastLayer;
      expect(map.hasLayer(layer)).to.be.true;
      expect(window.layerChooser.addOverlay.calledOnceWith(layer, 'places.kml')).to.be.true;
      clock.tick(500);
      expect(fit.calledOnce).to.be.true;

      const [spot, path] = layer.getLayers();
      expect(spot).to.be.instanceOf(ownL.Marker);
      expect(spot.getLatLng()).to.deep.equal(ownL.latLng(36.1, 140.1, 0));
      expect(spot.options.icon).to.be.instanceOf(ownL.DivIcon.ColoredSvg);
      expect(spot.options.icon.color).to.equal('#7e7e7e');
      expect(spot.options.icon.options).to.include({ iconSize: overlayKML.iconSizes.iconSize, iconAnchor: overlayKML.iconSizes.iconAnchor });
      expect(spot.getTooltip().getContent()).to.equal('Spot');
      expect(spot.getPopup().getContent()).to.equal('A <b>spot</b>');
      expect(path).to.be.instanceOf(ownL.Polyline);
      expect(path.getTooltip().getContent()).to.equal('Path');
      expect(path.getPopup()).to.be.undefined;
      expect(path.options).to.include({ color: '#555555', opacity: 1, weight: 2 });
    });

    it('keeps only the last file on the map', () => {
      overlayKML.control.loader.loadData(KML, 'a.kml');
      const first = overlayKML.lastLayer;
      overlayKML.control.loader.loadData('{"type":"Feature","properties":{},"geometry":{"type":"Point","coordinates":[140,36]}}', 'b.geojson');
      expect(map.hasLayer(first)).to.be.false;
      expect(map.hasLayer(overlayKML.lastLayer)).to.be.true;
      expect(window.layerChooser.addOverlay.args.map((args) => args[1])).to.deep.equal(['a.kml', 'b.geojson']);
    });

    it('tells the errors of loading', () => {
      sinon.stub(console, 'warn');
      overlayKML.control.loader.loadData('x', 'file.txt');
      expect(window.dialog.calledOnce).to.be.true;
      expect(window.dialog.args[0][0]).to.deep.equal({ title: 'Error', text: 'Unsupported file type (txt)' });
      expect(console.warn.calledOnce).to.be.true;
    });

    it('gives points the icon of their properties, or their color', () => {
      const { pointToLayer } = overlayKML.layerOptions;
      const latlng = ownL.latLng(1, 2);
      const web = pointToLayer({ properties: { icon: 'http://example.com/i.png' } }, latlng);
      expect(web.options.icon).to.be.instanceOf(ownL.Icon.Web);
      expect(web.options.icon.options).to.include({ iconUrl: 'http://example.com/i.png', className: 'leaflet-marker-web-icon', iconHeight: 24 });
      expect(pointToLayer({ properties: { color: '#123' } }, latlng).options.icon.color).to.equal('#123');
    });

    it('sizes web icons to their height, once loaded', () => {
      const icon = ownL.icon.web('http://example.com/i.png');
      const img = icon.createIcon();
      expect(img.tagName).to.equal('IMG');
      expect(img.className).to.include('leaflet-marker-web-icon');
      Object.defineProperty(img, 'width', { value: 32 });
      Object.defineProperty(img, 'height', { value: 16 });
      img.onload();
      expect(icon.options.iconSize).to.deep.equal([48, 24]);
      expect(icon.options.iconAnchor).to.deep.equal([24, 12]);
      expect(img.style.width).to.equal('24px');
      expect(img.style.height).to.equal('48px');
      expect(img.style.marginLeft).to.equal('-24px');
      expect(img.style.marginTop).to.equal('-12px');

      const sized = new ownL.Icon.Web('u', { iconSize: [5, 5] });
      expect(sized.createIcon().onload).to.be.null;
    });
  });
});
