import { existsSync, readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { JSDOM } from 'jsdom';
import { transform } from 'esbuild';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../core/code/utils.js');
// setup is not on window: the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/fix-china-map-offset.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const { setup } = new Function(`${code}\nreturn { setup };`)();

const fix = window.plugin.fixChinaMapOffset;

// a Leaflet of its own, as setup changes L.TileLayer for good
const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
dom.window.eval(readFileSync(new URL('../../core/external/leaflet-src.js', import.meta.url), 'utf8'));
const ownL = dom.window.L;

const BEIJING = [39.9087, 116.3975];
const SHANGHAI = [31.2304, 121.4737];
const TOKYO = [35.6812, 139.7671];
const SEOUL = [37.5665, 126.978];

describe('fix-china-map-offset', () => {
  describe('China area', () => {
    it('tells the places Google maps distort', () => {
      expect(fix.isInChina(...BEIJING)).to.be.true;
      expect(fix.isInChina(...SHANGHAI)).to.be.true;
      expect(fix.isInChina(43.8, 87.6)).to.be.true; // Ürümqi
      expect(fix.isInChina(22.5431, 114.0579)).to.be.true; // Shenzhen
      expect(fix.isInChina(22.2793, 114.1628)).to.be.false; // Hong Kong
      expect(fix.isInChina(22.1987, 113.5439)).to.be.false; // Macau
      expect(fix.isInChina(...SEOUL)).to.be.false;
      expect(fix.isInChina(25.033, 121.5654)).to.be.false; // Taipei
    });

    it('tells nothing outside the box around China, the South China Sea included', () => {
      expect(fix.isInChina(16.8, 112.3)).to.be.undefined;
      expect(fix.isInChina(...TOKYO)).to.be.undefined;
      expect(fix.isInChina(51.5, -0.1)).to.be.undefined;
      expect(fix.isInChina(56, 120)).to.be.undefined;
    });
  });

  describe('WGS-84 to GCJ-02', () => {
    it('moves positions as the maps of China are moved', () => {
      const cases = [
        [BEIJING, [39.910103499, 116.403743573]],
        [SHANGHAI, [31.228457738, 121.478223059]],
        [
          [35, 105],
          [34.999098632, 105.003286241],
        ],
        [TOKYO, [35.68153722, 139.771282237]],
      ];
      for (const [[lat, lng], [gcjLat, gcjLng]] of cases) {
        const gcj = fix.wgs_gcj({ lat, lng });
        expect(Object.keys(gcj)).to.deep.equal(['lat', 'lng']);
        expect(gcj.lat, `lat of ${lat}, ${lng}`).to.be.closeTo(gcjLat, 1e-9);
        expect(gcj.lng, `lng of ${lat}, ${lng}`).to.be.closeTo(gcjLng, 1e-9);
      }
    });
  });

  describe('setup', () => {
    let stubL;
    let update;
    let mutant;

    before(() => {
      stubL = globalThis.L;
      globalThis.L = ownL;
      update = sinon.spy();
      ownL.GridLayer.GoogleMutant = ownL.GridLayer.extend({ options: { type: 'roadmap' }, _update: update });
      setup();
    });

    after(() => {
      globalThis.L = stubL;
    });

    beforeEach(() => {
      update.resetHistory();
      mutant = { setCenter: sinon.spy() };
    });

    afterEach(() => {
      sinon.restore();
    });

    it('runs at boot', () => {
      expect(setup.priority).to.equal('boot');
    });

    it('moves the tiles of the layers that ask for it, in China only', () => {
      const plain = ownL.tileLayer('');
      const fixed = ownL.tileLayer('', { needFixChinaOffset: true });
      const bounds = sinon.stub(ownL.GridLayer.prototype, '_getTiledPixelBounds').returnsArg(0);
      const transform = sinon.stub(ownL.GridLayer.prototype, '_setZoomTransform').returnsArg(1);

      const beijing = ownL.latLng(BEIJING);
      expect(plain._getTiledPixelBounds(beijing)).to.equal(beijing);
      expect(beijing._gcj).to.be.undefined;

      const moved = fixed._getTiledPixelBounds(beijing);
      expect(moved).to.deep.equal(fix.wgs_gcj(beijing));
      expect(beijing._gcj).to.equal(moved);
      expect(beijing._notChina).to.be.false;
      expect(fixed._setZoomTransform({}, beijing, 10)).to.equal(moved);
      expect(transform.args[0][2]).to.equal(10);

      const seoul = ownL.latLng(SEOUL);
      expect(fixed._getTiledPixelBounds(seoul)).to.equal(seoul);
      expect(seoul._notChina).to.be.true;
      expect(seoul._gcj).to.be.false;
      expect(bounds.callCount).to.equal(3);
    });

    it('checks the area again only 100km away from where it last did', () => {
      const fixed = ownL.tileLayer('', { needFixChinaOffset: true });
      const isInChina = sinon.spy(fix, 'isInChina');
      expect(fixed._isInChina(ownL.latLng(BEIJING))).to.be.true;
      // 80km east of Beijing: as Beijing
      expect(fixed._isInChina(ownL.latLng(39.9087, 117.33))).to.be.true;
      expect(isInChina.calledOnce).to.be.true;
      expect(fixed._isInChina(ownL.latLng(SEOUL))).to.be.false;
      expect(isInChina.calledTwice).to.be.true;
      const marked = ownL.latLng(BEIJING);
      marked._notChina = true;
      expect(fixed._isInChina(marked)).to.be.false;
      expect(isInChina.calledTwice).to.be.true;
    });

    it('fixes Google maps but their satellite imagery, and hybrid maps by moving their labels', () => {
      expect(new ownL.GridLayer.GoogleMutant({ type: 'roadmap' }).options).to.include({ className: 'google-mutant', needFixChinaOffset: true });
      expect(new ownL.GridLayer.GoogleMutant({ type: 'satellite' }).options.needFixChinaOffset).to.be.false;
      expect(new ownL.GridLayer.GoogleMutant({ type: 'hybrid' }).options.needFixChinaOffset).to.be.false;

      const center = ownL.latLng(SHANGHAI);
      const map = { getCenter: () => center, getZoom: () => 12, project: (ll, zoom) => ownL.CRS.EPSG3857.latLngToPoint(ownL.latLng(ll), zoom) };

      const road = new ownL.GridLayer.GoogleMutant({ type: 'roadmap' });
      Object.assign(road, { _map: map, _mutant: mutant });
      road._update();
      expect(update.calledOnceWith(center)).to.be.true;
      expect(update.thisValues[0]).to.equal(road);
      expect(mutant.setCenter.calledOnceWith(fix.wgs_gcj(center))).to.be.true;
      expect(center._gcj).to.deep.equal(fix.wgs_gcj(center));

      const satellite = new ownL.GridLayer.GoogleMutant({ type: 'satellite' });
      Object.assign(satellite, { _map: map, _mutant: mutant });
      satellite._update(ownL.latLng(BEIJING));
      expect(mutant.setCenter.calledOnce).to.be.true;

      const rule = [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules])
        .find((r) => r.selectorText === '.google-mutant .leaflet-tile img:nth-child(2)');
      expect(rule.style.transform).to.equal('');
      const hybrid = new ownL.GridLayer.GoogleMutant({ type: 'hybrid' });
      Object.assign(hybrid, { _map: map, _mutant: mutant });
      const beijing = ownL.latLng(BEIJING);
      hybrid._update(beijing);
      expect(mutant.setCenter.calledOnce).to.be.true;
      const offset = map.project(beijing, 12).subtract(map.project(fix.wgs_gcj(beijing), 12));
      expect(rule.style.transform).to.equal(`translate3d(${offset.x}px, ${offset.y}px, 0px)`);

      const tokyo = ownL.latLng(TOKYO);
      road._update(tokyo);
      expect(mutant.setCenter.calledOnce).to.be.true;
    });
  });
});
