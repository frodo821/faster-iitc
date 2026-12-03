import { existsSync, readFileSync } from 'node:fs';
import { transform } from 'esbuild';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap } from '../boundary/_leaflet.js';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
// setup is not on window: the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/tidy-links.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const imported = new Function(`${code}\nreturn { setup };`)();

const tidyLinks = window.plugin.tidyLinks;
const { L: realL, window: win } = realLeaflet();
// the library the build includes in the plugin
const Delaunay = new Function(`${readFileSync(new URL('../../plugins/external/delaunay.js', import.meta.url), 'utf8')}\nreturn Delaunay;`)();

describe('tidy-links', () => {
  let stubL;
  let replaced;
  let map;

  // a portal marker on the map, `dx` and `dy` pixels from the center
  const addPortal = (guid, dx, dy) => {
    const latlng = map.unproject(map.project(map.getCenter()).add([dx, dy]));
    const marker = realL.circleMarker(latlng, { guid }).addTo(map);
    window.portals[guid] = marker;
    return marker;
  };
  const drawnEdges = () =>
    tidyLinks.layer
      .getLayers()
      .map((line) => {
        const [a, b] = line.getLatLngs().map((ll) => Object.keys(window.portals).find((guid) => window.portals[guid].getLatLng().equals(ll)));
        return [a, b].sort().join('-');
      })
      .sort();

  before(() => {
    stubL = globalThis.L;
    globalThis.L = realL;
  });

  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    replaced = {
      map: window.map,
      portals: window.portals,
      addHook: window.addHook,
      removeHook: window.removeHook,
      layerChooser: window.layerChooser,
      drawTools: window.plugin.drawTools,
      Delaunay: window.Delaunay,
    };
    map = createMap(realL, win);
    window.map = map;
    window.portals = {};
    window.addHook = sinon.spy();
    window.removeHook = sinon.spy();
    window.layerChooser = { addOverlay: sinon.spy() };
    window.Delaunay = Delaunay;
    delete window.plugin.drawTools;
    imported.setup();
  });

  afterEach(() => {
    map.remove();
    Object.assign(window, replaced);
    if (replaced.drawTools) window.plugin.drawTools = replaced.drawTools;
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  it('sets up a layer that is off by default, and its style', () => {
    expect(tidyLinks.Delaunay).to.equal(Delaunay);
    expect(window.layerChooser.addOverlay.calledOnceWith(tidyLinks.layer, 'Tidy Links', { default: false })).to.be.true;
    expect(tidyLinks.layer).to.be.instanceOf(realL.LayerGroup);
    expect(tidyLinks.layer.getTooltip().getContent()).to.equal('Tidy Links: too many portals!');
    expect(tidyLinks.layer.getTooltip().options).to.include({ className: 'tidy-links-error', direction: 'center' });
    expect(tidyLinks.layer.getCenter()).to.deep.equal(map.getCenter());
    const style = document.head.querySelector('style');
    expect(style.textContent.replace(/\s+/g, ' ').trim()).to.equal(
      '.tidy-links-error { color: #F88; font-size: 20px; font-weight: bold; text-align: center; ' +
        'text-shadow: -1px -1px #000, 1px -1px #000, -1px 1px #000, 1px 1px #000; background-color: rgba(0,0,0,0.6); ' +
        'width: 300px; border: none; }'
    );
  });

  describe('locations', () => {
    it('takes the portals in view without drawn filters', () => {
      addPortal('a', 0, 0);
      addPortal('b', 100, 0);
      addPortal('far', 5000, 0);
      expect(tidyLinks.getLocations()).to.deep.equal([[window.portals.a, window.portals.b]]);
    });

    it('takes the portals of each drawn filter apart, and skips those with none', () => {
      addPortal('a', 0, 0);
      addPortal('b', 100, 0);
      addPortal('c', 200, 0);
      window.plugin.drawTools = {
        getLocationFilters: () => [(p) => p.options.guid !== 'b', () => false, (p) => p.options.guid === 'b'],
      };
      const portals = window.portals;
      expect(tidyLinks.getLocations()).to.deep.equal([[portals.a, portals.c], [portals.b]]);

      window.plugin.drawTools.getLocationFilters = () => [];
      expect(tidyLinks.getLocations()).to.deep.equal([[portals.a, portals.b, portals.c]]);
    });

    it('counts the portals tested against the limit across the filters', () => {
      ['a', 'b', 'c'].forEach((guid, i) => addPortal(guid, i * 10, 0));
      window.plugin.drawTools = { getLocationFilters: () => [() => true, () => true] };
      const portals = window.portals;
      expect(tidyLinks.getLocations(2)).to.deep.equal([]);
      expect(tidyLinks.getLocations(3)).to.deep.equal([[portals.a, portals.b, portals.c]]);
      expect(tidyLinks.getLocations(4)).to.deep.equal([[portals.a, portals.b, portals.c]]);
      expect(tidyLinks.getLocations(6)).to.deep.equal([
        [portals.a, portals.b, portals.c],
        [portals.a, portals.b, portals.c],
      ]);
    });
  });

  describe('links', () => {
    it('draws each edge of the triangulation once, in the style of the plugin', () => {
      addPortal('a', 0, 0);
      addPortal('b', 100, 0);
      addPortal('c', 0, 100);
      addPortal('d', 100, 100);
      addPortal('e', 50, 40);
      tidyLinks.layer.addTo(map);

      expect(drawnEdges()).to.deep.equal(['a-b', 'a-c', 'a-e', 'b-d', 'b-e', 'c-d', 'c-e', 'd-e']);
      const line = tidyLinks.layer.getLayers()[0];
      expect(line).to.be.instanceOf(realL.Polyline);
      expect(line.options).to.include({ color: 'red', opacity: 1, weight: 1.5, dashArray: '6,4', interactive: false });
    });

    it('updates as the map data or the drawn filters change, while shown', () => {
      const filterEvents = new realL.Evented();
      window.plugin.drawTools = { filterEvents };
      tidyLinks.layer.addTo(map);
      expect(window.addHook.calledOnceWith('mapDataRefreshEnd', tidyLinks.update)).to.be.true;
      expect(filterEvents.listens('changed')).to.be.true;

      map.removeLayer(tidyLinks.layer);
      expect(window.removeHook.calledOnceWith('mapDataRefreshEnd', tidyLinks.update)).to.be.true;
      expect(filterEvents.listens('changed')).to.be.false;
    });

    it('redraws on update, and says when there are no portals to link', () => {
      addPortal('a', 0, 0);
      addPortal('b', 100, 0);
      addPortal('c', 0, 100);
      tidyLinks.layer.addTo(map);
      expect(drawnEdges()).to.deep.equal(['a-b', 'a-c', 'b-c']);
      expect(tidyLinks.layer.isTooltipOpen()).to.be.false;

      window.portals.c.remove();
      delete window.portals.c;
      addPortal('d', 100, 100);
      tidyLinks.update();
      expect(drawnEdges()).to.deep.equal(['a-b', 'a-d', 'b-d']);

      window.portals = {};
      tidyLinks.update();
      expect(tidyLinks.layer.isTooltipOpen()).to.be.true;
      expect(tidyLinks.layer.getLayers()).to.have.length(3);
    });
  });
});
