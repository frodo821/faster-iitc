import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../core/code/options.js');
await import('../../plugins/bookmarks.js');

const bookmarks = window.plugin.bookmarks;
const empty = () => ({ idOthers: { label: 'Others', state: 1, bkmrk: {} } });

describe('bookmarks data', () => {
  let replaced;

  before(() => {
    replaced = {
      runHooks: window.runHooks,
      addHook: window.addHook,
      mpe: window.plugin.mpe,
      sync: window.plugin.sync,
      utils: IITC.utils,
      portals: window.portals,
    };
  });

  after(() => {
    Object.assign(window, { runHooks: replaced.runHooks, addHook: replaced.addHook, portals: replaced.portals });
    Object.assign(window.plugin, { mpe: replaced.mpe, sync: replaced.sync });
    if (replaced.mpe === undefined) delete window.plugin.mpe;
    if (replaced.sync === undefined) delete window.plugin.sync;
    IITC.utils = replaced.utils;
  });

  beforeEach(() => {
    localStorage.clear();
    window.runHooks = sinon.spy();
    window.addHook = sinon.spy();
    delete window.plugin.mpe;
    bookmarks.KEY_STORAGE = 'plugin-bookmarks';
    bookmarks.bkmrksObj = {};
    bookmarks.updateQueue = {};
    bookmarks.updatingQueue = {};
    bookmarks.enableSync = false;
    bookmarks.statusBox = {};
    sinon.stub(console, 'log');
    // drawn by options_window, which is not loaded here
    replaced.refresh = IITC.options.refresh;
    IITC.options.refresh = sinon.spy();
  });

  afterEach(() => {
    IITC.options.refresh = replaced.refresh;
    sinon.restore();
  });

  describe('text', () => {
    it('escapes a label for HTML, and back', () => {
      const text = 'Tom & Jerry <b> "x" \'y\' a/b c\\d';
      expect(bookmarks.escapeHtml(text)).to.equal('Tom &amp; Jerry &lt;b&gt; &quot;x&quot; &#039;y&#039; a&#47;b c&#92;d');
      expect(bookmarks.unescapeHtml(bookmarks.escapeHtml(text))).to.equal(text);
    });

    it('escapes characters beyond ASCII', () => {
      expect(bookmarks.escapeUnicode('Café ✓ a')).to.equal('Caf\\u00e9 \\u2713 a');
    });

    it('makes ids from the time, a count and a random number', () => {
      sinon.useFakeTimers({ now: 1700000000000 });
      bookmarks.IDcount = 7;
      const id = bookmarks.generateID();
      expect(id).to.match(/^id17000000000007([1-9]|[1-9][0-9])$/);
      expect(bookmarks.IDcount).to.equal(8);
    });
  });

  describe('storage', () => {
    it('creates empty bookmarks and box settings', () => {
      sinon.stub(bookmarks, 'saveStorage').callThrough();
      bookmarks.createStorage();

      expect(JSON.parse(localStorage.getItem('plugin-bookmarks'))).to.deep.equal({ maps: empty(), portals: empty() });
      expect(JSON.parse(localStorage.getItem('plugin-bookmarks-box'))).to.deep.equal({ show: 1, page: 0, pos: { x: 100, y: 100 } });
      expect(IITC.options.refresh.calledWith('bookmarks')).to.be.true;

      localStorage.setItem('plugin-bookmarks', '{"maps":{},"portals":{}}');
      bookmarks.createStorage();
      expect(localStorage.getItem('plugin-bookmarks')).to.equal('{"maps":{},"portals":{}}');

      bookmarks.loadStorage();
      bookmarks.loadStorageBox();
      expect(bookmarks.currentProject).to.deep.equal({ maps: {}, portals: {} });
      expect(bookmarks.statusBox).to.deep.equal({ show: 1, page: 0, pos: { x: 100, y: 100 } });
    });

    it('moves the bookmarks of old versions', () => {
      localStorage.setItem('plugin-bookmarks-maps-data', JSON.stringify({ bkmrk_maps: { m: 1 } }));
      localStorage.setItem('plugin-bookmarks-portals-data', JSON.stringify({ bkmrk_portals: { p: 2 } }));
      localStorage.setItem('plugin-bookmarks-status-box', '{}');

      bookmarks.upgradeToNewStorage();

      expect(localStorage.getItem('plugin-bookmarks')).to.equal('{"maps":{"m":1},"portals":{"p":2}}');
      expect(localStorage.getItem('plugin-bookmarks-maps-data')).to.be.null;
      expect(localStorage.getItem('plugin-bookmarks-portals-data')).to.be.null;
      expect(localStorage.getItem('plugin-bookmarks-status-box')).to.be.null;
    });

    it('stores a queue, or removes it when there is none', () => {
      bookmarks.updateQueue = { a: true };
      bookmarks.storeLocal(bookmarks.UPDATE_QUEUE);
      expect(localStorage.getItem('plugin-bookmarks-queue')).to.equal('{"a":true}');

      bookmarks.updateQueue = null;
      bookmarks.storeLocal(bookmarks.UPDATE_QUEUE);
      expect(localStorage.getItem('plugin-bookmarks-queue')).to.be.null;
    });
  });

  describe('portal bookmarks', () => {
    const marker = { options: { guid: 'g1', data: { title: 'Fountain' } }, getLatLng: () => ({ lat: 1.5, lng: -2.25 }) };

    beforeEach(() => {
      bookmarks.currentProject = { maps: empty(), portals: { idOthers: { label: 'Others', state: 1, bkmrk: {} }, f: { label: 'F', state: 0, bkmrk: {} } } };
      sinon.stub(bookmarks, 'refreshBkmrks');
      sinon.stub(bookmarks, 'generateID').returns('idNew');
      window.portals = { g1: marker };
    });

    it('adds a portal by its marker, with or without saving', () => {
      bookmarks.addPortalBookmarkByMarker(marker, false);
      expect(bookmarks.currentProject.portals.idOthers.bkmrk).to.deep.equal({ idNew: { guid: 'g1', latlng: '1.5,-2.25', label: 'Fountain' } });
      expect(localStorage.getItem('plugin-bookmarks')).to.be.null;
      expect(window.runHooks.called).to.be.false;

      bookmarks.addPortalBookmarkByGuid('g1', true);
      expect(JSON.parse(localStorage.getItem('plugin-bookmarks'))).to.deep.equal(bookmarks.currentProject);
      expect(bookmarks.refreshBkmrks.calledOnce).to.be.true;
      expect(window.runHooks.calledOnceWith('pluginBkmrksEdit', { target: 'portal', action: 'add', id: 'idNew', guid: 'g1' })).to.be.true;

      expect(() => bookmarks.addPortalBookmarkByGuid('nope', true)).to.throw('Could not find portal information for guid "nope"');
    });

    it('adds a portal the old way', () => {
      bookmarks.addPortalBookmark('g2', '3,4', 'Statue');
      expect(bookmarks.currentProject.portals.idOthers.bkmrk.idNew).to.deep.equal({ guid: 'g2', latlng: '3,4', label: 'Statue' });
      expect(window.runHooks.calledOnceWith('pluginBkmrksEdit', { target: 'portal', action: 'add', id: 'idNew', guid: 'g2' })).to.be.true;
    });

    it('finds a portal in any folder, and the star takes it out again', () => {
      bookmarks.currentProject.portals.f.bkmrk.b1 = { guid: 'g1', latlng: '1.5,-2.25', label: 'Fountain' };
      localStorage.setItem('plugin-bookmarks', JSON.stringify(bookmarks.currentProject));
      expect(bookmarks.findByGuid('g1')).to.deep.equal({ id_folder: 'f', id_bookmark: 'b1' });
      expect(bookmarks.findByGuid('g9')).to.be.undefined;

      bookmarks.switchStarPortal('g1');
      expect(bookmarks.findByGuid('g1')).to.be.undefined;
      expect(window.runHooks.calledOnceWith('pluginBkmrksEdit', { target: 'portal', action: 'remove', folder: 'f', id: 'b1', guid: 'g1' })).to.be.true;

      window.selectedPortal = 'g1';
      bookmarks.switchStarPortal();
      expect(bookmarks.findByGuid('g1')).to.deep.equal({ id_folder: 'idOthers', id_bookmark: 'idNew' });
    });
  });

  describe('search', () => {
    it('finds maps and portals by their label', () => {
      window.escapeHtmlSpecialChars ??= (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      bookmarks.currentProject = {
        maps: { idOthers: { label: 'Others', bkmrk: { m1: { label: 'Home <3', latlng: '1,2', z: 15 } } } },
        portals: {
          f: { label: 'Farm & co', bkmrk: { p1: { label: 'Big home', latlng: '3,4', guid: 'g' }, p2: { label: 'Other', latlng: '5,6', guid: 'h' } } },
        },
      };
      const results = [];
      bookmarks.onSearch({ term: 'HOME', addResult: (result) => results.push(result) });

      expect(results).to.have.lengthOf(2);
      expect(results[0]).to.deep.include({ title: 'Home &lt;3', description: 'Map in folder "Others"', zoom: 15 });
      expect([results[0].position.lat, results[0].position.lng]).to.deep.equal(['1', '2']);
      expect(results[1]).to.deep.include({ title: 'Big home', description: 'Bookmark in folder "Farm &amp; co"', guid: 'g' });
      expect(results[1].onSelected).to.equal(bookmarks.onSearchResultSelected);
    });
  });

  describe('sync', () => {
    const project = (portals, maps = empty()) => ({ maps, portals });

    beforeEach(() => {
      window.plugin.sync = { registerMapForSync: sinon.spy(), updateMap: sinon.spy() };
      sinon.stub(bookmarks, 'refreshBkmrks');
      sinon.stub(bookmarks, 'resetAllStars');
    });

    it('names the lists of the default project as before, and those of other projects after the project', () => {
      expect(bookmarks.makeSyncKey('plugin-bookmarks', 'portals')).to.equal('portals');
      expect(bookmarks.makeSyncKey('MPE_x|y', 'maps')).to.equal('MPE_x|y|maps');
      expect(bookmarks.parseSyncKey('portals')).to.deep.equal({ storageKey: 'plugin-bookmarks', list: 'portals' });
      expect(bookmarks.parseSyncKey('MPE_x|y|maps')).to.deep.equal({ storageKey: 'MPE_x|y', list: 'maps' });
    });

    it('puts every project in the map sync keeps, and registers it', () => {
      localStorage.setItem('plugin-bookmarks', JSON.stringify(project({ a: 1 })));
      localStorage.setItem('MPE_b', JSON.stringify({ portals: { b: 2 } }));
      localStorage.setItem('MPE_c', 'not json');
      window.plugin.mpe = { obj: { projects: { bookmarks: { pj: ['MPE_b', 'MPE_c'] } } } };
      const addHook = window.addHook;

      bookmarks.registerFieldForSyncing();

      expect(bookmarks.bkmrksObj).to.deep.equal({
        portals: { a: 1 },
        maps: empty(),
        'MPE_b|portals': { b: 2 },
        'MPE_b|maps': empty(),
        'MPE_c|portals': empty(),
        'MPE_c|maps': empty(),
      });
      expect(addHook.calledWith('mpe', bookmarks.reconcileAfterMpeChange)).to.be.true;
      expect(addHook.calledWith('pluginMpeReady', bookmarks.seedSyncMap)).to.be.true;
      expect(window.plugin.sync.registerMapForSync.calledOnceWith('bookmarks', 'bkmrksObj', bookmarks.syncCallback, bookmarks.syncInitialized)).to.be.true;
    });

    it('waits for sync', () => {
      delete window.plugin.sync;
      const addHook = window.addHook;
      bookmarks.registerFieldForSyncing();
      expect(addHook.calledOnceWith('pluginSyncReady', bookmarks.registerFieldForSyncing)).to.be.true;
    });

    it('sends the project changed a moment after sync is ready', () => {
      const clock = sinon.useFakeTimers();
      localStorage.setItem('plugin-bookmarks', JSON.stringify(project({ a: 1 })));
      bookmarks.syncBkmrks();
      expect(localStorage.getItem('plugin-bookmarks-queue')).to.equal('{"portals":true,"maps":true}');
      clock.tick(10000);
      expect(window.plugin.sync.updateMap.called).to.be.false;

      bookmarks.syncInitialized('bookmarks', 'other');
      expect(bookmarks.enableSync).to.be.false;
      bookmarks.syncInitialized('bookmarks', 'bkmrksObj');
      expect(bookmarks.enableSync).to.be.true;
      clock.tick(4999);
      expect(window.plugin.sync.updateMap.called).to.be.false;
      clock.tick(1);

      expect(window.plugin.sync.updateMap.calledOnceWith('bookmarks', 'bkmrksObj', ['portals', 'maps'])).to.be.true;
      expect(bookmarks.updateQueue).to.deep.equal({});
      expect(localStorage.getItem('plugin-bookmarks-updating-queue')).to.equal('{"portals":true,"maps":true}');
      expect(localStorage.getItem('plugin-bookmarks-queue')).to.equal('{}');
    });

    describe('after another client wrote the file', () => {
      it('rebuilds every project from the file', () => {
        bookmarks.bkmrksObj = { portals: { a: 1 }, 'MPE_b|maps': { b: 2 }, 'MPE_b|other': { c: 3 } };
        window.plugin.mpe = { obj: { projects: { bookmarks: { pj: ['MPE_b'] } } }, data: { scanStorageForOne: sinon.spy() } };

        bookmarks.syncCallback('bookmarks', 'bkmrksObj', null, true);

        expect(JSON.parse(localStorage.getItem('plugin-bookmarks'))).to.deep.equal({ portals: { a: 1 }, maps: empty() });
        expect(JSON.parse(localStorage.getItem('MPE_b'))).to.deep.equal({ maps: { b: 2 }, portals: empty() });
        expect(window.plugin.mpe.data.scanStorageForOne.calledOnceWith('bookmarks')).to.be.true;
        expect(bookmarks.refreshBkmrks.calledOnce).to.be.true;
        expect(bookmarks.resetAllStars.calledOnce).to.be.true;
        expect(window.runHooks.calledOnceWith('pluginBkmrksSyncEnd', { target: 'all', action: 'sync' })).to.be.true;
        expect(bookmarks.updateQueue).to.deep.equal({});
      });

      it('does nothing for other fields, or a change of its own', () => {
        bookmarks.syncCallback('bookmarks', 'other', null, true);
        bookmarks.syncCallback('bookmarks', 'bkmrksObj', null, false);
        bookmarks.syncCallback();
        expect(bookmarks.refreshBkmrks.called).to.be.false;
      });

      it('keeps a project the file lacks, and sends it back', () => {
        localStorage.setItem('MPE_b', JSON.stringify(project({ b: 1 })));
        bookmarks.bkmrksObj = { portals: { a: 1 }, maps: {} };
        window.plugin.mpe = { obj: { projects: { bookmarks: { pj: ['MPE_b'] } } } };

        bookmarks.syncCallback('bookmarks', 'bkmrksObj', null, true);

        expect(bookmarks.bkmrksObj['MPE_b|portals']).to.deep.equal({ b: 1 });
        expect(bookmarks.updateQueue).to.deep.equal({ 'MPE_b|portals': true, 'MPE_b|maps': true });
        expect(JSON.parse(localStorage.getItem('plugin-bookmarks-queue'))).to.deep.equal(bookmarks.updateQueue);
      });

      it('deletes a project marked deleted, and switches away from it when open', () => {
        const clock = sinon.useFakeTimers({ now: 1000000 });
        localStorage.setItem('MPE_b', '{}');
        bookmarks.KEY_STORAGE = 'MPE_b';
        bookmarks.bkmrksObj = { portals: {}, maps: {}, 'MPE_b|deleted': 999000, 'plugin-bookmarks|deleted': 1 };
        window.plugin.mpe = { action: { switchProject: sinon.spy() } };

        bookmarks.syncCallback('bookmarks', 'bkmrksObj', null, true);

        expect(localStorage.getItem('MPE_b')).to.be.null;
        expect(window.plugin.mpe.action.switchProject.calledOnceWith('bookmarks', 'plugin-bookmarks')).to.be.true;
        // the mark stays while it may be needed
        expect(bookmarks.bkmrksObj['MPE_b|deleted']).to.equal(999000);
        expect(bookmarks.updateQueue).to.deep.equal({});

        clock.tick(bookmarks.DELETED_MARK_TTL + 1);
        bookmarks.syncCallback('bookmarks', 'bkmrksObj', null, true);
        expect(bookmarks.bkmrksObj['MPE_b|deleted']).to.be.undefined;
        expect(bookmarks.updateQueue).to.deep.equal({ 'MPE_b|deleted': true });
      });

      it('drops the mark of a project that is back', () => {
        bookmarks.bkmrksObj = { portals: {}, maps: {}, 'MPE_b|portals': { b: 1 }, 'MPE_b|deleted': Date.now() };
        bookmarks.syncCallback('bookmarks', 'bkmrksObj', null, true);
        expect(localStorage.getItem('MPE_b')).to.not.be.null;
        expect(bookmarks.bkmrksObj['MPE_b|deleted']).to.be.undefined;
        expect(bookmarks.updateQueue).to.deep.equal({ 'MPE_b|deleted': true });
      });
    });

    describe('after a change of the projects', () => {
      it('marks a project deleted, and drops its lists', () => {
        sinon.useFakeTimers({ now: 5000 });
        bookmarks.bkmrksObj = { portals: {}, maps: {}, 'MPE_b|portals': {}, 'MPE_b|maps': {}, 'MPE_c|deleted': 1 };

        bookmarks.reconcileAfterMpeChange({ data: { namespace: 'bookmarks' } });

        expect(bookmarks.bkmrksObj).to.deep.equal({ portals: {}, maps: {}, 'MPE_b|deleted': 5000, 'MPE_c|deleted': 1 });
        expect(bookmarks.updateQueue).to.deep.equal({ 'MPE_b|portals': true, 'MPE_b|maps': true, 'MPE_b|deleted': true });
        expect(localStorage.getItem('plugin-bookmarks-queue')).to.not.be.null;
      });

      it('adds a project made a moment ago', () => {
        bookmarks.bkmrksObj = { portals: {}, maps: {}, 'MPE_n|deleted': 1 };
        bookmarks.KEY_STORAGE = 'MPE_n';
        window.plugin.mpe = { obj: { projects: { bookmarks: { pj: ['MPE_n'] } } } };

        bookmarks.reconcileAfterMpeChange({ data: { namespace: 'bookmarks' } });

        expect(bookmarks.bkmrksObj).to.deep.equal({ portals: {}, maps: {}, 'MPE_n|portals': empty(), 'MPE_n|maps': empty() });
        expect(bookmarks.updateQueue).to.deep.equal({ 'MPE_n|portals': true, 'MPE_n|maps': true, 'MPE_n|deleted': true });
      });

      it('ignores other plugins, and changes that change nothing', () => {
        bookmarks.bkmrksObj = { portals: {}, maps: {} };
        bookmarks.reconcileAfterMpeChange({ data: { namespace: 'drawTools' } });
        bookmarks.reconcileAfterMpeChange({ data: { namespace: 'bookmarks' } });
        expect(bookmarks.updateQueue).to.deep.equal({});
        expect(localStorage.getItem('plugin-bookmarks-queue')).to.be.null;
      });
    });
  });

  describe('highlighter and stars', () => {
    beforeEach(() => {
      bookmarks.currentProject = { maps: empty(), portals: { f: { label: 'F', bkmrk: { b: { guid: 'g', latlng: '1,2', label: 'A & B' } } } } };
    });

    it('makes bookmarked portals red', () => {
      const setStyle = sinon.spy();
      bookmarks.highlight({ portal: { options: { ent: ['g'] }, setStyle } });
      bookmarks.highlight({ portal: { options: { ent: ['h'] }, setStyle } });
      expect(setStyle.calledOnceWith({ fillColor: 'red' })).to.be.true;
    });

    it('highlights anew when the portals bookmarked change, while it is the highlighter', () => {
      const replacedPortal = IITC.portal;
      IITC.portal = { highlighter: { change: sinon.spy() } };
      try {
        window._current_highlighter = 'Other';
        bookmarks.highlightRefresh({ target: 'portal', action: 'add' });
        expect(IITC.portal.highlighter.change.called).to.be.false;

        window._current_highlighter = 'Bookmarked Portals';
        bookmarks.highlightRefresh({ target: 'folder', action: 'open' });
        bookmarks.highlightRefresh({ target: 'map', action: 'add' });
        expect(IITC.portal.highlighter.change.called).to.be.false;
        for (const data of [
          { target: 'portal', action: 'add' },
          { target: 'folder', action: 'remove' },
          { target: 'all', action: 'import' },
          { target: 'all', action: 'reset' },
          { target: 'all', action: 'MPEswitch' },
          { action: 'sync' },
        ]) {
          bookmarks.highlightRefresh(data);
        }
        expect(IITC.portal.highlighter.change.callCount).to.equal(6);
        expect(IITC.portal.highlighter.change.alwaysCalledWith('Bookmarked Portals')).to.be.true;
      } finally {
        IITC.portal = replacedPortal;
        delete window._current_highlighter;
      }
    });

    it('puts a star on each bookmarked portal, and takes them off', () => {
      const replaced = { portal: IITC.portal, registerMarkerForOMS: window.registerMarkerForOMS, map: IITC.map, starLayerGroup: bookmarks.starLayerGroup };
      const layers = [];
      bookmarks.starLayerGroup = { removeLayer: (layer) => layers.splice(layers.indexOf(layer), 1) };
      sinon.stub(L.Marker.prototype, 'addTo').callsFake(function () {
        layers.push(this);
        return this;
      });
      L.Marker.prototype.on = function (event, handler) {
        this.handlers = { [event]: handler };
      };
      const bindTooltip = sinon.spy(L.Marker.prototype, 'bindTooltip');
      L.Icon = class {
        constructor(options) {
          this.options = options;
        }
      };
      IITC.portal = { display: { renderDetails: sinon.spy() } };
      IITC.map = { tooltipAnchors: { pinHead: [0, -30] } };
      IITC.utils = { isTouchDevice: () => false, escapeHtml: (text) => text.replace('&', '&amp;') };
      window.registerMarkerForOMS = sinon.spy();
      try {
        bookmarks.starLayers = {};
        bookmarks.resetAllStars();

        expect(Object.keys(bookmarks.starLayers)).to.deep.equal(['g']);
        expect(layers).to.deep.equal([bookmarks.starLayers.g]);
        expect(bindTooltip.calledOnceWith('A &amp; B')).to.be.true;
        expect(window.registerMarkerForOMS.calledOnceWith(bookmarks.starLayers.g)).to.be.true;
        bookmarks.starLayers.g.handlers.spiderfiedclick();
        expect(IITC.portal.display.renderDetails.calledOnceWith('g')).to.be.true;

        // the bookmark is gone by the time the hook runs
        delete bookmarks.currentProject.portals.f.bkmrk.b;
        bookmarks.editStar({ target: 'portal', action: 'remove', guid: 'g' });
        expect(layers).to.deep.equal([]);
        expect(bookmarks.starLayers).to.deep.equal({});

        // a portal bookmarked twice, as an import edited by hand may have it: one star, kept until both are gone
        bookmarks.currentProject.portals.f.bkmrk = { b1: { guid: 'g', latlng: '1,2', label: 'A' }, b2: { guid: 'g', latlng: '1,2', label: 'A' } };
        bookmarks.resetAllStars();
        expect(layers).to.deep.equal([bookmarks.starLayers.g]);
        delete bookmarks.currentProject.portals.f.bkmrk.b1;
        bookmarks.editStar({ target: 'portal', action: 'remove', guid: 'g' });
        expect(layers).to.deep.equal([bookmarks.starLayers.g]);
        delete bookmarks.currentProject.portals.f.bkmrk.b2;
        bookmarks.editStar({ target: 'portal', action: 'remove', guid: 'g' });
        expect(layers).to.deep.equal([]);
        expect(bookmarks.starLayers).to.deep.equal({});
        bookmarks.currentProject.portals.f.bkmrk.b = { guid: 'g', latlng: '1,2', label: 'A & B' };

        window.portals = { h: { getLatLng: () => [3, 4], options: { data: {} } } };
        bookmarks.editStar({ target: 'portal', action: 'add', guid: 'h' });
        expect(Object.keys(bookmarks.starLayers)).to.deep.equal(['h']);
        // g, then g twice; h has no title
        expect(bindTooltip.callCount).to.equal(3);

        bookmarks.editStar({ target: 'all', action: 'import' });
        expect(Object.keys(bookmarks.starLayers)).to.deep.equal(['g']);
      } finally {
        IITC.portal = replaced.portal;
        IITC.map = replaced.map;
        window.registerMarkerForOMS = replaced.registerMarkerForOMS;
        bookmarks.starLayerGroup = replaced.starLayerGroup;
        bookmarks.starLayers = {};
        delete L.Marker.prototype.on;
        delete L.Icon;
      }
    });
  });
});
