import { existsSync, readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { transform } from 'esbuild';
import { realLeaflet } from '../boundary/_leaflet.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

// the parts of the Google Maps API the plugin uses: a circle gives the box around it as its bounds
const METERS_PER_DEGREE = 111320;
class GoogleLatLng {
  constructor(lat, lng) {
    this._lat = lat;
    this._lng = lng;
  }
  lat() {
    return this._lat;
  }
  lng() {
    return this._lng;
  }
}
class GoogleCircle {
  setCenter(center) {
    this.center = center;
  }
  setRadius(radius) {
    this.radius = radius;
  }
  getBounds() {
    const dLat = this.radius / METERS_PER_DEGREE;
    const dLng = dLat / Math.cos((this.center.lat() * Math.PI) / 180);
    return {
      contains: (p) => Math.abs(p.lat() - this.center.lat()) <= dLat && Math.abs(p.lng() - this.center.lng()) <= dLng,
    };
  }
}
const google = { maps: { LatLng: GoogleLatLng, Circle: GoogleCircle } };

window.plugin = window.plugin || {};
window.google = google;
// setup is not on window: the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/farms-find.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const { setup } = new Function(`${code}\nreturn { setup };`)();
delete window.google;

const farmFind = window.plugin.farmFind;
const { L: realL } = realLeaflet();

describe('farms-find', () => {
  let stubL;
  let replaced;
  let button;

  // a portal `north` and `east` meters from (35, 139)
  const portal = (guid, level, north, east) => {
    const lat = 35 + north / METERS_PER_DEGREE;
    const lng = 139 + east / (METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
    return (window.portals[guid] = realL.circleMarker([lat, lng], { guid, level }));
  };

  before(() => {
    stubL = globalThis.L;
    globalThis.L = realL;
  });

  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    replaced = { portals: window.portals, layerChooser: window.layerChooser, toolbox: IITC.toolbox, google: window.google };
    window.google = google;
    window.portals = {};
    window.layerChooser = { addOverlay: sinon.spy() };
    button = undefined;
    IITC.toolbox = { addButton: (options) => (button = options), updateButton: sinon.spy() };
    document.body.innerHTML = '';
    sinon.stub(console, 'log');
    setup();
  });

  afterEach(() => {
    Object.assign(window, { portals: replaced.portals, layerChooser: replaced.layerChooser, google: replaced.google });
    if (replaced.google === undefined) delete window.google;
    IITC.toolbox = replaced.toolbox;
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  it('measures distances on the earth', () => {
    const from = new GoogleLatLng(35, 139);
    expect(from.distanceFrom({ lat: 35, lng: 139 })).to.equal(0);
    expect(from.distanceFrom({ lat: 36, lng: 139 })).to.be.closeTo(111318.8, 0.1);
    expect(from.distanceFrom({ lat: 35, lng: 140 })).to.be.closeTo(91186.7, 0.1);
    expect(new GoogleLatLng(0, 0).distanceFrom({ lat: 0, lng: 180 })).to.be.closeTo(20037392.1, 0.1);
  });

  it('sets up a button, a level selector, a layer and its style', () => {
    expect(button).to.deep.equal({ id: 'findFarmClick', label: 'L7 Farms', title: 'Check portals in view for L7 farms', action: farmFind.checkPortals });
    expect(farmFind).to.include({ minLevel: 7, minNearby: 5, Radius: 500 });
    expect(window.layerChooser.addOverlay.calledOnceWith(farmFind.levelLayerGroup, 'Farms')).to.be.true;
    const select = document.getElementById('farm_level_select');
    expect(select.parentNode).to.equal(document.body);
    expect(select.getAttribute('onchange')).to.equal('window.plugin.farmFind.changeLevel()');
    expect([...select.options].map((option) => option.value)).to.deep.equal(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(select.value).to.equal('7');
    const style = document.head.querySelector('style');
    expect(style.type).to.equal('text/css');
    expect(style.textContent).to.match(/^#farm_level_select \{ position: absolute; top: calc\(var\(--safe-area-inset-top\) \+ 5px\);/);
    expect(style.textContent).to.include('body.smartphone.show-controls #farm_level_select {');

    select.value = '5';
    farmFind.changeLevel();
    expect(farmFind.minLevel).to.equal('5');
    expect(
      IITC.toolbox.updateButton.calledOnceWith('findFarmClick', {
        label: 'L5 Farms',
        title: 'Check portals in view for L5 farms',
        action: farmFind.checkPortals,
      })
    ).to.be.true;
  });

  it('counts the portals of the level near a portal', () => {
    const center = portal('c', 8, 0, 0);
    portal('a', 7, 100, 100);
    portal('b', 6, 100, 100);
    portal('far', 8, 600, 0);
    expect(farmFind.getNearbyPortalCount(center)).to.equal(2);
  });

  it('draws a circle around each group of more than 5 portals with 5 others near', () => {
    for (let i = 0; i < 7; i++) portal(`a${i}`, 8, i * 20, 0);
    for (let i = 0; i < 6; i++) portal(`b${i}`, 7, 5000, i * 30);
    for (let i = 0; i < 5; i++) portal(`c${i}`, 8, -5000, i * 30);
    portal('low', 5, 5000, 10);

    farmFind.checkPortals();
    expect(console.log.args.map((args) => String(args[0])).filter((line) => line.startsWith('Farm'))).to.deep.equal([
      // the level 5 portal is near enough to the level 7 ones: only those near it count
      'Farm Portals: 14',
      'Farm 1: 7 portals',
      'Farm 2: 7 portals',
    ]);
    const circles = farmFind.levelLayerGroup.getLayers();
    expect(circles).to.have.length(2);
    const [a, b] = circles;
    expect(a).to.be.instanceOf(realL.Circle);
    expect(a.getLatLng().lat).to.be.closeTo(35 + 60 / METERS_PER_DEGREE, 1e-9);
    expect(a.getLatLng().lng).to.be.closeTo(139, 1e-9);
    expect(a.getRadius()).to.be.closeTo(60, 0.2);
    expect(b.getRadius()).to.be.closeTo(75, 0.2);
    expect(a.options).to.include({ color: 'red', opacity: 0.7, fill: true, fillColor: 'red', fillOpacity: 0.7, weight: 15, interactive: true });
    // the counts by level, as the plugin has them
    expect(a.getPopup().getContent()).to.equal(
      'Portal Count<br>Level 1: undefined<br>Level 2: undefined<br>Level 3: undefined<br>Level 4: undefined<br>' +
        'Level 5: undefined<br>Level 6: undefined<br>Level 7: undefined<br>Level 8: NaN<br>'
    );
    expect(farmFind.drawnItems).to.be.instanceOf(realL.FeatureGroup);

    farmFind.checkPortals();
    expect(farmFind.levelLayerGroup.getLayers()).to.have.length(2);
  });

  it('joins a group into one it reaches', () => {
    // a chain of portals 100m apart: all but the two at each end have more than 5 others within the box of 500m,
    // and the group found from the second one is joined by the one found from the eighth
    for (let i = 0; i < 10; i++) portal(`p${i}`, 8, 0, i * 100);
    farmFind.checkPortals();
    expect(farmFind.levelLayerGroup.getLayers()).to.have.length(1);
    expect(console.log.args.map((args) => String(args[0])).filter((line) => line.startsWith('Farm '))).to.deep.equal(['Farm Portals: 8', 'Farm 1: 8 portals']);
  });
});
