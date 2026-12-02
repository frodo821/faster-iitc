import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the search, as plugins see it: IITC.search (also window.search), the query a `search` hook
 * handler receives and adds results to, the list of results it shows, and the results core itself adds.
 * Baseline: upstream (see ./deviations.js).
 */

let search; // IITC.search as search.js makes it
let defaultHandlers; // the `search` handlers search_hooks.js adds
let saved;

before(async () => {
  await import('../../core/code/utils.js');
  await import('../../core/code/hooks.js');
  const outer = IITC.search;
  await import('../../core/code/search.js');
  search = IITC.search;
  // other specs may have loaded search_query.js into the IITC.search of the mocks already
  await import('../../core/code/search_query.js');
  search.Query = search.Query || outer.Query;
  await import('../../core/code/search_query_results_view.js');
  const before = (window._hooks.search || []).slice();
  await import('../../core/code/search_hooks.js');
  defaultHandlers = window._hooks.search.filter((handler) => !before.includes(handler));
  IITC.search = outer;
});

describe('boundary: search', () => {
  beforeEach(() => {
    saved = { search: IITC.search, popover: IITC.popover, portals: window.portals, portal: IITC.portal };
    IITC.search = search;
    IITC.popover = { close: sinon.spy() };
    window.portals = {};
  });

  afterEach(() => {
    sinon.restore();
    IITC.search = saved.search;
    IITC.popover = saved.popover;
    IITC.portal = saved.portal;
    window.portals = saved.portals;
    document.body.innerHTML = '';
  });

  describe('boundary: IITC.search', () => {
    beforeEach(() => {
      document.body.innerHTML = '<input id="search"><button id="searchcancel"></button><div id="searchwrapper"></div>';
      search.lastSearch = null;
      sinon.stub(window, 'runHooks');
    });

    it('is also window.search, with the legacy addSearchResult', () => {
      expect(window.search).to.equal(IITC.search);
      const query = { addPortalResult: sinon.spy() };
      window.search.addSearchResult(query, { title: 'P' }, 'guid');
      expect(query.addPortalResult.calledOnceWith({ title: 'P' }, 'guid')).to.be.true;
      expect(search.doSearch).to.be.a('function');
      expect(search.setup).to.be.a('function');
      expect(search.Query).to.be.a('function');
      expect(search.QueryResultsView).to.be.a('function');
    });

    it('starts a query, shown in #searchwrapper, and keeps it as lastSearch', () => {
      search.doSearch('  fountain ', false);
      const query = search.lastSearch;
      expect(query).to.be.an.instanceof(search.Query);
      expect(query.term).to.equal('fountain');
      expect(query.confirmed).to.equal(false);
      expect(window.runHooks.calledOnceWith('search', query)).to.be.true;
      expect(document.querySelector('#searchwrapper > .searchquery')).to.exist;
      expect(document.querySelector('#searchcancel').classList.contains('visible')).to.be.true;
      expect(IITC.popover.close.calledOnce).to.be.true;
    });

    it('waits for 3 characters unless confirmed', () => {
      search.doSearch('ab', false);
      expect(search.lastSearch).to.equal(null);
      search.doSearch('ab', true);
      expect(search.lastSearch.term).to.equal('ab');
      expect(search.lastSearch.confirmed).to.equal(true);
    });

    it('does not repeat the same query, nor replace a confirmed one with an unconfirmed one', () => {
      search.doSearch('fountain', true);
      const first = search.lastSearch;
      search.doSearch('fountain', true);
      search.doSearch('fountains', false);
      expect(search.lastSearch).to.equal(first);
      expect(window.runHooks.callCount).to.equal(1);
    });

    it('hides the last query for a new one, and clears it for an empty term', () => {
      search.doSearch('fountain', false);
      const first = search.lastSearch;
      search.doSearch('fountain', true);
      expect(search.lastSearch).to.not.equal(first);
      expect(document.querySelectorAll('#searchwrapper > .searchquery')).to.have.length(1);
      search.doSearch('', true);
      expect(search.lastSearch).to.equal(null);
      expect(document.querySelector('#searchwrapper > .searchquery')).to.not.exist;
      expect(document.querySelector('#searchcancel').classList.contains('visible')).to.be.false;
    });
  });

  describe('boundary: IITC.search.Query', () => {
    let map;
    beforeEach(() => {
      document.body.innerHTML = '<div id="searchwrapper"></div>';
      sinon.stub(window, 'runHooks');
      map = {
        setView: sinon.stub(window.map, 'setView'),
        fitBounds: sinon.stub(window.map, 'fitBounds'),
        addLayer: sinon.stub(window.map, 'addLayer'),
        removeLayer: sinon.stub(window.map, 'removeLayer'),
      };
    });

    const items = () => Array.from(document.querySelectorAll('#searchwrapper .searchquery ul > li'));

    it('gives the search hook the query with term, confirmed and the methods to add results', () => {
      const query = new search.Query('fountain', true);
      expect(window.runHooks.calledOnceWith('search', query)).to.be.true;
      expect(query.term).to.equal('fountain');
      expect(query.confirmed).to.equal(true);
      expect(query.results).to.deep.equal([]);
      expect(query.addResult).to.be.a('function');
      expect(query.addPortalResult).to.be.a('function');
    });

    it('shows a header and the list of results, the newest last', () => {
      const query = new search.Query('fountain', true);
      query.show();
      const container = document.querySelector('#searchwrapper > div.searchquery');
      expect(container.querySelector('h3').textContent).to.equal('fountain');
      expect(items().map((li) => li.textContent)).to.deep.equal(['No local results, searching online...']);

      query.addResult({ title: '<b>One</b>', description: 'first <i>one</i>', icon: 'one.png' });
      query.addResult({ title: 'Two' });
      const [one, two] = items();
      expect(items()).to.have.length(2);
      expect(one.tabIndex).to.equal(0);
      expect(one.querySelector('a').innerHTML).to.equal('<b>One</b>');
      expect(one.querySelector('a').style.backgroundImage).to.equal('url("one.png")');
      expect(one.querySelector('br + em').innerHTML).to.equal('first <i>one</i>');
      expect(two.querySelector('a').textContent).to.equal('Two');
      expect(two.querySelector('em')).to.not.exist;

      query.hide();
      expect(document.querySelector('.searchquery')).to.not.exist;
    });

    it('shortens a long unconfirmed term in the header, and collapses on a click on it', () => {
      const query = new search.Query('abcdefghijklmnopqrstuvwxyz', false);
      query.show();
      const header = document.querySelector('.searchquery h3');
      expect(header.textContent).to.equal('abcdefgh…stuvwxyz (Return to load more)');
      expect(items().map((li) => li.textContent)).to.deep.equal(['No local results.']);
      header.click();
      expect(document.querySelector('.searchquery').classList.contains('collapsed')).to.be.true;
    });

    it('on a click calls onSelected with the result and the event, which may keep the map where it is', () => {
      const query = new search.Query('fountain', true);
      query.show();
      const onSelected = sinon.stub().returns(true);
      const result = { title: 'One', position: new L.LatLng(1, 2), onSelected };
      query.addResult(result);
      items()[0].click();
      expect(onSelected.calledOnce).to.be.true;
      expect(onSelected.firstCall.args[0]).to.equal(result);
      expect(onSelected.firstCall.args[1].type).to.equal('click');
      expect(map.setView.called).to.be.false;
      expect(query.selectedResult).to.equal(result);
    });

    it('moves the map to a selected result, and zooms in on a double click', () => {
      const query = new search.Query('fountain', true);
      const layer = { layer: true };
      const position = new L.LatLng(1, 2);
      const result = { title: 'One', position, layer };
      query.addResult(result);
      query.onResultSelected(result, { type: 'click' });
      expect(map.setView.calledOnceWith(position)).to.be.true;
      expect(map.addLayer.calledOnceWith(layer)).to.be.true;
      query.onResultSelected(result, { type: 'dblclick' });
      expect(map.setView.secondCall.args).to.deep.equal([position, window.DEFAULT_ZOOM]);
      expect(map.removeLayer.calledWith(layer)).to.be.true;
    });

    it('calls onRemove of the selected result when it is hidden', () => {
      const query = new search.Query('fountain', true);
      const onRemove = sinon.spy();
      const result = { title: 'One', position: new L.LatLng(1, 2), layer: {}, onSelected: () => true, onRemove };
      query.addResult(result);
      query.onResultSelected(result, { type: 'click' });
      query.hide();
      expect(onRemove.calledOnceWith(result)).to.be.true;
    });

    it('adds a portal as a result with its team, level, health and resonators', () => {
      const query = new search.Query('fountain', true);
      query.addPortalResult({ title: 'Fountain', team: 'ENLIGHTENED', level: 7, health: 85, resCount: 8, latE6: 1500000, lngE6: 2500000 }, 'guid');
      const [result] = query.results;
      expect(result.title).to.equal('Fountain');
      expect(result.description).to.equal('ENL, L7, 85%, 8 Resonators');
      expect(result.position).to.include({ lat: 1.5, lng: 2.5 });
      expect(result.icon).to.match(/^data:image\/svg\+xml;base64,/);
      expect(result.onSelected).to.be.a('function');
    });
  });

  describe('boundary: the results core adds to a search', () => {
    const run = async (term, confirmed) => {
      const query = { term, confirmed, results: [], portals: [] };
      query.addResult = (result) => query.results.push(result);
      query.addPortalResult = (data, guid) => query.portals.push([data, guid]);
      for (const handler of defaultHandlers) await handler(query);
      return query;
    };

    it('adds the loaded portals whose title contains the term, in any case', async () => {
      window.portals = {
        a: { options: { data: { title: 'Old Fountain' } } },
        b: { options: { data: { title: 'Church' } } },
        c: { options: { data: {} } },
      };
      const query = await run('FOUNTAIN', false);
      expect(query.portals).to.deep.equal([[{ title: 'Old Fountain' }, 'a']]);
    });

    it('adds coordinates, decimal and in degrees, minutes and seconds', async () => {
      const query = await run('51.5074, -0.1278 50°31\'03.8"N 7°59\'05.3"E 51.5074,-0.1278', false);
      expect(query.results.map((r) => r.title)).to.deep.equal(['51.507400,-0.127800', '50.517722,7.984806']);
      const [first] = query.results;
      expect(first.description).to.equal('geo coordinates');
      expect(first.position).to.include({ lat: 51.5074, lng: -0.1278 });
      expect(first.onSelected).to.be.a('function');
    });

    it('adds the portal of a GUID in the term, from the details known', async () => {
      const details = { title: 'Fountain' };
      IITC.portal = { details: { get: sinon.stub().returns(details), request: sinon.stub() } };
      const guid = '0123456789abcdef0123456789abcdef.16';
      const query = await run(`see ${guid}`, false);
      expect(query.portals).to.deep.equal([[details, guid]]);
      expect(IITC.portal.details.request.called).to.be.false;
    });

    it('asks OpenStreetMap only for a confirmed term, first within the map view', async () => {
      const fetch = sinon.stub(globalThis, 'fetch').resolves({
        json: async () => [{ place_id: 1, display_name: 'Fountain, Town', type: 'fountain', lat: '1.5', lon: '2.5', icon: 'i.png' }],
      });
      sinon.stub(window.map, 'getBounds').returns({ getSouthWest: () => ({ lat: 1, lng: 2 }), getNorthEast: () => ({ lat: 3, lng: 4 }) });
      window.NOMINATIM = 'https://nominatim/?q=';

      await run('fountain', false);
      expect(fetch.called).to.be.false;

      const query = await run('fountain', true);
      expect(fetch.calledOnceWith('https://nominatim/?q=fountain&viewbox=2,1,4,3&bounded=1')).to.be.true;
      expect(query.results).to.have.length(1);
      expect(query.results[0]).to.include({ title: 'Fountain, Town', description: 'Type: fountain', icon: 'i.png' });
      expect(query.results[0].position).to.include({ lat: 1.5, lng: 2.5 });
    });
  });
});
