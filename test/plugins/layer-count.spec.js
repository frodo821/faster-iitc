import { describe, it, before, after, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin } from './_run-plugin.js';

/* global L */
/* eslint-disable no-unused-expressions */

describe('layer-count', () => {
  const saved = {};
  let container, calculate;

  before(() => {
    Object.assign(saved, { Control: L.Control, GeodesicPolygon: L.GeodesicPolygon, map: window.map, fields: window.fields, pnpoly: window.pnpoly });
    // a Leaflet control adds the element onAdd makes
    L.Control = {
      extend: (props) =>
        function () {
          return Object.assign(Object.create(props), {
            addTo(m) {
              container = this.onAdd(m);
              return this;
            },
          });
        },
    };
    L.GeodesicPolygon = class {};
    window.map = { on: sinon.spy(), off: sinon.spy(), latLngToLayerPoint: (latlng) => ({ ...latlng, projected: true }) };
    // a ring holds the point when it says so
    window.pnpoly = (ring) => ring.some((point) => point.inside);
    runPlugin('layer-count').setup();
  });

  after(() => {
    Object.assign(L, { Control: saved.Control, GeodesicPolygon: saved.GeodesicPolygon });
    Object.assign(window, { map: saved.map, fields: saved.fields, pnpoly: saved.pnpoly });
    delete window.plugin.drawTools;
  });

  afterEach(() => sinon.restore());

  const button = () => container.querySelector('a');
  const tooltip = () => container.querySelector('.leaflet-control-layer-count-tooltip');
  const field = (team, inside) => ({ options: { team }, _rings: [[{ inside }]] });

  it('adds its style, and a button to the top left of the map', () => {
    const styles = [...document.head.querySelectorAll('style')];
    expect(styles.at(-1).type).to.equal('text/css');
    expect(styles.at(-1).textContent).to.equal('@include_string:layer-count.css@');
    expect(container.className).to.equal('leaflet-control-layer-count leaflet-bar');
    expect(button().className).to.equal('leaflet-bar-part');
    expect(button().dataset.popover).to.equal('Count nested fields');
    expect(button().getAttribute('aria-label')).to.equal('Count nested fields');
  });

  it('counts on map clicks while the button is active', () => {
    const clock = sinon.useFakeTimers();
    button().click();
    expect(button().classList.contains('active')).to.be.true;
    expect(window.map.on.lastCall.args[0]).to.equal('click');
    calculate = window.map.on.lastCall.args[1];
    clock.tick(10);
    expect(tooltip().textContent).to.equal('Click on map');

    button().click();
    expect(button().classList.contains('active')).to.be.false;
    expect(window.map.off.lastCall.args).to.deep.equal(['click', calculate]);
  });

  it('counts the fields of each team over the point', () => {
    const count = (fields) => {
      window.fields = fields;
      calculate({ layerPoint: { x: 1, y: 2 } });
      return tooltip().innerHTML;
    };
    const { TEAM_RES: res, TEAM_ENL: enl, TEAM_MAC: mac } = window;
    expect(count({})).to.equal('No fields');
    expect(count({ a: field(res, true), b: field(res, true), c: field(enl, true), d: field(enl, false) })).to.equal('Res: 2 + Enl: 1 = 3 fields');
    expect(count({ a: field(res, true), b: field(mac, true) })).to.equal('Res: 1 field(s)');
    expect(count({ a: field(enl, true) })).to.equal('Enl: 1 field(s)');
    // a field not drawn yet: its corners projected
    expect(count({ a: { options: { team: enl }, _latlngs: [{ inside: true }, {}, {}] } })).to.equal('Enl: 1 field(s)');
  });

  it('counts the polygons of draw tools too', () => {
    const polygon = (inside) => Object.assign(new L.GeodesicPolygon(), { _rings: [[{ inside }]] });
    const layers = [polygon(true), polygon(false), { _rings: [[{ inside: true }]] }, polygon(true)];
    window.plugin.drawTools = { drawnItems: { eachLayer: (fn) => layers.forEach(fn) } };
    window.fields = { a: field(window.TEAM_RES, true) };
    calculate({ layerPoint: {} });
    expect(tooltip().innerHTML).to.equal('Res: 1 field(s); draw: 2 polygon(s)');
  });
});
