import { existsSync, readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { transform } from 'esbuild';
import { realLeaflet } from '../boundary/_leaflet.js';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
// setup is not on window: the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/zaprange.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const { setup } = new Function(`${code}\nreturn { setup };`)();

const zaprange = window.plugin.zaprange;
const { L: realL } = realLeaflet();

describe('zaprange', () => {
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
    replaced = { map: window.map, portals: window.portals, addHook: window.addHook, layerChooser: window.layerChooser, PLAYER: window.PLAYER };
    hooks = {};
    zoom = 17;
    window.map = { getZoom: () => zoom, on: sinon.spy() };
    window.portals = {};
    window.addHook = (event, callback) => (hooks[event] = callback);
    window.layerChooser = { addOverlay: sinon.spy() };
    window.PLAYER = { team: 'ENLIGHTENED' };
    zaprange.zapLayers = {};
    document.body.innerHTML =
      '<div class="leaflet-control-layers-list">' +
      '<label><span>Zaprange Enlightened</span></label><label><span>Zaprange Resistance</span></label>' +
      '<label class="disabled"><span>Other</span></label><div><span>Zaprange Resistance</span></div></div>';
  });

  afterEach(() => {
    Object.assign(window, replaced);
    sinon.restore();
  });

  it('puts the layer of the team of the player first', () => {
    setup();
    expect(window.layerChooser.addOverlay.args.map((args) => args[1])).to.deep.equal(['Zaprange Enlightened', 'Zaprange Resistance']);
    window.PLAYER = { team: 'RESISTANCE' };
    window.layerChooser.addOverlay.resetHistory();
    setup();
    expect(window.layerChooser.addOverlay.args.map((args) => args[1])).to.deep.equal(['Zaprange Resistance', 'Zaprange Enlightened']);
    expect(window.layerChooser.addOverlay.args[0][0]).to.equal(zaprange.zapLayerResHolderGroup);
  });

  it('shows the circles only from zoom 16, and greys out its entries in the layer chooser below', () => {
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
    expect(window.map.on.calledOnceWith('zoomend', zaprange.showOrHide)).to.be.true;
    expect(zaprange.zapLayerEnlHolderGroup.hasLayer(zaprange.zapCircleEnlHolderGroup)).to.be.true;
    expect(zaprange.zapLayerResHolderGroup.hasLayer(zaprange.zapCircleResHolderGroup)).to.be.true;

    zoom = 15;
    zaprange.showOrHide();
    expect(zaprange.zapLayerEnlHolderGroup.hasLayer(zaprange.zapCircleEnlHolderGroup)).to.be.false;
    expect(zaprange.zapLayerResHolderGroup.hasLayer(zaprange.zapCircleResHolderGroup)).to.be.false;
    for (const name of ['Zaprange Enlightened', 'Zaprange Resistance']) {
      expect(label(name).className).to.equal('disabled');
      expect(label(name).getAttribute('data-popover')).to.equal('Zoom in to show those.');
    }
    expect(document.querySelector('.leaflet-control-layers-list div').hasAttribute('class')).to.be.false;

    zoom = 16;
    zaprange.showOrHide();
    expect(zaprange.zapLayerEnlHolderGroup.hasLayer(zaprange.zapCircleEnlHolderGroup)).to.be.true;
    for (const name of ['Zaprange Enlightened', 'Zaprange Resistance']) {
      expect(label(name).className).to.equal('');
      expect(label(name).hasAttribute('data-popover')).to.be.false;
    }
    expect(label('Other').className).to.equal('disabled');
  });

  it('draws the attack range of the portals of each team, in the layer of the team', () => {
    setup();
    const add = (guid, team, level) => {
      const portal = realL.circleMarker([1, 2], { guid, team, level });
      window.portals[guid] = portal;
      hooks.portalAdded({ portal });
      portal.fire('add');
      return portal;
    };
    add('e', 2, 8);
    add('r', 1, 1);
    add('n', 0, 0);

    expect(Object.keys(zaprange.zapLayers)).to.deep.equal(['e', 'r']);
    const circle = zaprange.zapLayers.e;
    expect(circle).to.be.instanceOf(realL.Circle);
    expect(circle.getRadius()).to.equal(75);
    expect(zaprange.zapLayers.r.getRadius()).to.equal(40);
    expect(circle.getLatLng().equals([1, 2])).to.be.true;
    expect(circle.options).to.deep.include({ color: 'red', opacity: 0.7, fillOpacity: 0.1, weight: 1, interactive: false, dashArray: [10, 6] });
    expect(zaprange.zapCircleEnlHolderGroup.hasLayer(circle)).to.be.true;
    expect(zaprange.zapCircleResHolderGroup.hasLayer(zaprange.zapLayers.r)).to.be.true;

    // an update of a portal with a range redraws it
    window.portals.e.options.level = 7;
    hooks.portalAdded({ portal: window.portals.e, previousData: {} });
    expect(zaprange.zapLayers.e.getRadius()).to.equal(70);
    expect(zaprange.zapCircleEnlHolderGroup.getLayers()).to.have.length(1);

    window.portals.e.fire('remove');
    expect(Object.keys(zaprange.zapLayers)).to.deep.equal(['r']);
    expect(zaprange.zapCircleEnlHolderGroup.getLayers()).to.be.empty;
  });
});
