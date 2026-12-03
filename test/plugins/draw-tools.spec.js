import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../core/code/options.js');
await import('../../plugins/draw-tools.js');

const drawTools = window.plugin.drawTools;
const options = IITC.options;

describe('draw-tools options', () => {
  let page;

  before(() => {
    drawTools.registerOptions();
    page = IITC.options._pages['draw-tools'];
  });

  beforeEach(() => {
    localStorage.clear();
    drawTools.currentColor = '#a24ac3';
    drawTools.merge.status = true;
    drawTools.EDFstatus = false;
    drawTools.editing = false;
    drawTools.fillPending = false;
    sinon.stub(drawTools, 'setDrawColor');
    sinon.stub(drawTools, 'toggleOpacityOpt');
    sinon.stub(drawTools, 'clearAndDraw');
  });

  afterEach(() => {
    sinon.restore();
  });

  it('defaults to the colors and modes drawing started with', () => {
    expect(options.get('draw-tools.color')).to.equal('#a24ac3');
    expect(options.get('draw-tools.resetBeforeImport')).to.be.false;
    expect(options.get('draw-tools.fill')).to.be.true;
  });

  describe('color', () => {
    it('remembers the color and applies it to new drawings', () => {
      options.set('draw-tools.color', '#51c34a');

      expect(JSON.parse(localStorage.getItem('iitc-option:draw-tools.color'))).to.equal('#51c34a');
      expect(drawTools.currentColor).to.equal('#51c34a');
      expect(drawTools.setDrawColor.calledOnceWithExactly('#51c34a')).to.be.true;
    });

    it('rejects a value that is not a color', () => {
      expect(options.set('draw-tools.color', 'purple')).to.be.false;
      expect(drawTools.setDrawColor.called).to.be.false;
    });
  });

  describe('reset before paste or import', () => {
    it('toggles through merge.toggle and keeps merge.status its opposite', () => {
      drawTools.merge.toggle();
      expect(options.get('draw-tools.resetBeforeImport')).to.be.true;
      expect(drawTools.merge.status).to.be.false;

      drawTools.merge.toggle();
      expect(options.get('draw-tools.resetBeforeImport')).to.be.false;
      expect(drawTools.merge.status).to.be.true;
    });
  });

  describe('toggles given a state', () => {
    it('store the state given, even after a change from elsewhere', () => {
      options.set('draw-tools.resetBeforeImport', true, { source: 'remote' });
      drawTools.merge.toggle(true);
      expect(options.get('draw-tools.resetBeforeImport')).to.be.true;

      options.set('draw-tools.fill', false, { source: 'remote' });
      drawTools.edfStatusToggle(false);
      expect(options.get('draw-tools.fill')).to.be.false;
    });
  });

  describe('fill while editing', () => {
    it('applies a fill change from elsewhere once deleting stops', () => {
      drawTools.onDeleteStart();
      drawTools.clearAndDraw.resetHistory();

      options.set('draw-tools.fill', false, { source: 'remote' });
      expect(drawTools.clearAndDraw.called).to.be.false;
      expect(drawTools.EDFstatus).to.be.false;

      drawTools.onDeleteStop();
      expect(drawTools.EDFstatus).to.be.true;
      expect(drawTools.clearAndDraw.calledOnce).to.be.true;
    });

    it('applies a fill change from elsewhere once editing stops', () => {
      drawTools.onEditStart();

      options.set('draw-tools.fill', false, { source: 'remote' });
      expect(drawTools.clearAndDraw.called).to.be.false;

      drawTools.onEditStop();
      expect(drawTools.EDFstatus).to.be.true;
      expect(drawTools.clearAndDraw.calledOnce).to.be.true;
    });

    it('restores the stored fill after deleting', () => {
      options.set('draw-tools.fill', false);
      expect(drawTools.EDFstatus).to.be.true;

      drawTools.onDeleteStart();
      expect(drawTools.EDFstatus).to.be.false;

      drawTools.onDeleteStop();
      expect(drawTools.EDFstatus).to.be.true;
    });

    it('does not redraw when editing stops with nothing pending', () => {
      drawTools.onEditStart();
      drawTools.onEditStop();
      expect(drawTools.clearAndDraw.called).to.be.false;
    });
  });

  describe('fill', () => {
    it('toggles through edfStatusToggle and redraws the polygons once', () => {
      drawTools.edfStatusToggle();

      expect(options.get('draw-tools.fill')).to.be.false;
      expect(drawTools.EDFstatus).to.be.true;
      expect(drawTools.toggleOpacityOpt.calledOnce).to.be.true;
      expect(drawTools.clearAndDraw.calledOnce).to.be.true;
    });
  });

  describe('options page', () => {
    const block = (title) => page.blocks.find((candidate) => candidate.title === title);
    const importBlock = () => page.blocks.find((candidate) => candidate.type === 'import');
    const KEY = 'plugin-draw-tools-layer';
    let replaced;

    beforeEach(() => {
      replaced = { utils: IITC.utils, confirm: globalThis.confirm, runHooks: window.runHooks };
      window.runHooks = () => {};
      drawTools.KEY_STORAGE = KEY;
      drawTools.drawnItems = { clearLayers: sinon.spy() };
      sinon.stub(drawTools, 'import');
      sinon.stub(drawTools, 'save');
    });

    afterEach(() => {
      globalThis.confirm = replaced.confirm;
      window.runHooks = replaced.runHooks;
      IITC.utils = replaced.utils;
    });

    it('exports what is stored, and refuses while nothing is drawn', () => {
      expect(() => block('Drawn items').data()).to.throw('Nothing is drawn yet');

      localStorage.setItem(KEY, '[{"type":"marker"}]');

      expect(block('Drawn items').data()).to.equal('[{"type":"marker"}]');
      expect(block('Drawn items')).to.include({ filename: 'IITC-drawn-items.json' });
    });

    it('refuses the other exports and optExport while nothing is drawn', () => {
      expect(() => block('Polygons as lines').data()).to.throw('Nothing is drawn yet');
      expect(() => block('Link for the standard Intel map').data()).to.throw('Nothing is drawn yet');
      expect(() => drawTools.optExport()).to.throw('Nothing is drawn yet');
    });

    it('imports pasted items and tells so', () => {
      expect(importBlock().onData('[{"type":"marker"}]')).to.equal('Imported drawn items');
      expect(drawTools.import.calledOnce).to.be.true;
      expect(drawTools.save.calledOnce).to.be.true;
    });

    it('refuses pasted text that is no drawn items', () => {
      sinon.stub(console, 'warn');
      expect(() => importBlock().onData('hello')).to.throw('Neither drawn items nor a link with drawn lines');
      expect(drawTools.save.called).to.be.false;
    });

    it('imports files, clearing the drawn items once when reset is on, and names the files without drawn items', async () => {
      sinon.stub(console, 'warn');
      sinon.stub(console, 'log');
      drawTools.merge.status = false;

      const report = await importBlock().onFiles([
        { name: 'a.json', text: '[]' },
        { name: 'b.json', text: 'oops' },
        { name: 'c.json', text: '[]' },
      ]);

      expect(report).to.equal('Imported drawn items; no drawn items in b.json');
      expect(drawTools.drawnItems.clearLayers.calledOnce).to.be.true;
      expect(drawTools.import.calledTwice).to.be.true;
    });

    it('fails when no file holds drawn items, and does nothing when none is picked', async () => {
      sinon.stub(console, 'warn');
      expect(() => importBlock().onFiles([{ name: 'b.json', text: 'oops' }])).to.throw('No drawn items in b.json');

      IITC.utils = { importFile: sinon.stub().resolves([]) };
      expect(await drawTools.optImport()).to.be.undefined;
    });

    it('deletes all drawn items only when confirmed', () => {
      sinon.stub(console, 'log');
      sinon.stub(drawTools, 'load');
      globalThis.confirm = () => false;
      expect(block('Delete all drawn items').action()).to.be.undefined;
      expect(drawTools.drawnItems.clearLayers.called).to.be.false;

      globalThis.confirm = () => true;
      expect(block('Delete all drawn items').action()).to.equal('Deleted all drawn items');
      expect(drawTools.drawnItems.clearLayers.calledOnce).to.be.true;
    });

    it('shows the warnings of the Intel link for what is drawn', () => {
      localStorage.setItem(KEY, '[{"type":"circle"}]');
      sinon.stub(drawTools, 'stockLink').returns({ url: 'https://intel.ingress.com/?pls=', warnings: ['Warning: Circles cannot be exported to stock intel'] });

      expect(block('Link for the standard Intel map').description()).to.equal('For players without IITC. Warning: Circles cannot be exported to stock intel');
    });

    it('draws the page again when the drawn items are saved or loaded', () => {
      const refresh = sinon.stub();
      const replacedRefresh = options.refresh;
      options.refresh = refresh;
      sinon.stub(console, 'log');
      drawTools.save.restore();
      drawTools.drawnItems.eachLayer = () => {};
      drawTools.itemMap = {};
      try {
        drawTools.save();
        drawTools.load();
      } finally {
        options.refresh = replacedRefresh;
      }
      expect(refresh.callCount).to.equal(2);
      expect(refresh.alwaysCalledWith('draw-tools')).to.be.true;
    });
  });
});

describe('draw-tools data', () => {
  // just enough of Leaflet and L.Geodesic for drawn items to be stored and read back
  class FakeLatLng {
    constructor(lat, lng) {
      this.lat = lat;
      this.lng = lng;
    }
  }
  const toLatLng = (ll) => (Array.isArray(ll) ? new FakeLatLng(ll[0], ll[1]) : new FakeLatLng(ll.lat, ll.lng));
  class FakePolyline {
    constructor(latLngs, options) {
      this._latlngs = latLngs.map(toLatLng);
      this.options = options;
    }
    getLatLngs() {
      return this._latlngs;
    }
  }
  class FakePolygon extends FakePolyline {}
  class FakeCircle {
    constructor(latLng, radius, options) {
      this._latlng = toLatLng(latLng);
      this._radius = radius;
      this.options = options;
    }
    getLatLng() {
      return this._latlng;
    }
    getRadius() {
      return this._radius;
    }
  }
  class FakeMarker {
    constructor(latLng, options) {
      this._latlng = toLatLng(latLng);
      this.options = options;
    }
    getLatLng() {
      return this._latlng;
    }
  }
  class FakeIcon {
    constructor(color) {
      this.options = { color };
    }
  }
  class FakeGroup {
    constructor() {
      this.layers = [];
    }
    addLayer(layer) {
      this.layers.push(layer);
    }
    clearLayers() {
      this.layers = [];
    }
    eachLayer(fn) {
      this.layers.slice().forEach(fn);
    }
  }

  const KEY = 'plugin-draw-tools-layer';
  const leafletNames = [
    'GeodesicPolyline',
    'GeodesicPolygon',
    'GeodesicCircle',
    'Polyline',
    'Polygon',
    'Circle',
    'Marker',
    'geodesicPolyline',
    'geodesicPolygon',
    'geodesicCircle',
  ];
  let replaced;
  let hooks;
  let uuid;

  before(() => {
    replaced = { L: Object.fromEntries(leafletNames.map((name) => [name, L[name]])), ColoredSvg: L.DivIcon.ColoredSvg };
    Object.assign(L, {
      GeodesicPolyline: FakePolyline,
      GeodesicPolygon: FakePolygon,
      GeodesicCircle: FakeCircle,
      Polyline: class {},
      Polygon: class {},
      Circle: class {},
      Marker: FakeMarker,
      geodesicPolyline: (latLngs, options) => new FakePolyline(latLngs, options),
      geodesicPolygon: (latLngs, options) => new FakePolygon(latLngs, options),
      geodesicCircle: (latLng, radius, options) => new FakeCircle(latLng, radius, options),
    });
    L.DivIcon.ColoredSvg = FakeIcon;
  });

  after(() => {
    Object.assign(L, replaced.L);
    L.DivIcon.ColoredSvg = replaced.ColoredSvg;
  });

  beforeEach(() => {
    localStorage.clear();
    hooks = [];
    replaced.window = { runHooks: window.runHooks, registerMarkerForOMS: window.registerMarkerForOMS };
    // other specs load MPE and sync, which draw-tools reads when they are there
    replaced.plugins = { mpe: window.plugin.mpe, sync: window.plugin.sync };
    delete window.plugin.mpe;
    delete window.plugin.sync;
    replaced.portal = IITC.portal;
    replaced.refresh = options.refresh;
    options.refresh = () => {};
    window.runHooks = (name, data) => hooks.push([name, data]);
    window.registerMarkerForOMS = sinon.spy();
    IITC.portal = { display: { makePermalink: () => 'https://intel.ingress.com/?ll=1,2&z=15' } };
    uuid = 0;
    sinon.stub(drawTools, 'generateId').callsFake(() => `id-${++uuid}`);
    sinon.stub(drawTools, 'delaySync');
    sinon.stub(console, 'log');
    sinon.stub(console, 'warn');
    drawTools.KEY_STORAGE = KEY;
    drawTools.currentColor = '#a24ac3';
    drawTools.merge.status = true;
    drawTools.EDFstatus = false;
    drawTools.itemMap = {};
    drawTools.updateQueue = {};
    drawTools.currentMarker = drawTools.getMarkerIcon('#a24ac3');
    drawTools.setOptions();
    drawTools.drawnItems = new FakeGroup();
  });

  afterEach(() => {
    Object.assign(window, replaced.window);
    IITC.portal = replaced.portal;
    options.refresh = replaced.refresh;
    sinon.restore();
    Object.assign(window.plugin, replaced.plugins);
  });

  const stored = () => JSON.parse(localStorage.getItem(KEY));
  const items = [
    {
      type: 'polyline',
      latLngs: [
        { lat: 1, lng: 2 },
        { lat: 3, lng: 4 },
      ],
      color: '#ff0000',
      id: 'a',
    },
    {
      type: 'polygon',
      latLngs: [
        { lat: 1, lng: 2 },
        { lat: 3, lng: 4 },
        { lat: 5, lng: 6 },
      ],
      color: '#00ff00',
      id: 'b',
    },
    { type: 'circle', latLng: { lat: 7, lng: 8 }, radius: 100, color: '#0000ff', id: 'c' },
    { type: 'marker', latLng: { lat: 9, lng: 10 }, color: '#123456', id: 'd' },
  ];

  describe('import and save', () => {
    it('stores the items as they were imported, with their ids', () => {
      drawTools.import(items);
      drawTools.save();

      expect(stored()).to.deep.equal(items);
      expect(hooks).to.deep.equal([['pluginDrawTools', { event: 'import' }]]);
      expect(window.registerMarkerForOMS.calledOnce).to.be.true;
    });

    it('draws each item with the options of its kind and its own color', () => {
      drawTools.import(items);
      const [line, polygon, circle, marker] = drawTools.drawnItems.layers;

      expect(line).to.be.instanceOf(FakePolyline).and.not.instanceOf(FakePolygon);
      expect(line.options).to.deep.equal({ ...drawTools.lineOptions, color: '#ff0000' });
      expect(polygon.options).to.deep.equal({ ...drawTools.polygonOptions, color: '#00ff00' });
      expect(circle.options).to.deep.equal({ ...drawTools.polygonOptions, color: '#0000ff' });
      expect(marker.options.icon.options.color).to.equal('#123456');
      expect(marker.options.zIndexOffset).to.equal(2000);
    });

    it('gives items without an id a new one, and skips items of unknown kind', () => {
      drawTools.import([{ type: 'marker', latLng: { lat: 1, lng: 2 } }, { type: 'text' }]);
      drawTools.save();

      expect(stored()).to.deep.equal([{ type: 'marker', latLng: { lat: 1, lng: 2 }, color: '#a24ac3', id: 'id-1' }]);
      expect(console.warn.calledWith('unknown layer type "text" when loading draw tools layer')).to.be.true;
    });

    it('takes the values of an object as items', () => {
      drawTools.import({ first: items[0], second: items[3] });
      drawTools.save();

      expect(stored()).to.deep.equal([items[0], items[3]]);
    });

    it('gives a new id to a duplicated one', () => {
      drawTools.import([items[3], items[3]]);
      drawTools.save();

      expect(stored().map((item) => item.id)).to.deep.equal(['d', 'id-1']);
    });

    it('keeps itemMap in step and queues what changed for sync', () => {
      drawTools.itemMap[`${KEY}::gone`] = { type: 'marker' };
      drawTools.itemMap['other-project::x'] = { type: 'marker' };
      drawTools.import(items.slice(0, 2));
      drawTools.save();

      expect(Object.keys(drawTools.itemMap).sort()).to.deep.equal(['other-project::x', `${KEY}::a`, `${KEY}::b`]);
      expect(drawTools.itemMap[`${KEY}::a`]).to.deep.equal(items[0]);
      expect(Object.keys(drawTools.updateQueue).sort()).to.deep.equal([`${KEY}::a`, `${KEY}::b`, `${KEY}::gone`]);
      expect(drawTools.delaySync.calledOnce).to.be.true;

      drawTools.updateQueue = {};
      drawTools.save();
      expect(drawTools.updateQueue).to.deep.equal({});
      expect(drawTools.delaySync.calledOnce).to.be.true;
    });

    it('loads what is stored, and nothing when the store is broken', () => {
      localStorage.setItem(KEY, JSON.stringify(items));
      drawTools.load();
      expect(drawTools.drawnItems.layers).to.have.length(4);

      drawTools.drawnItems.clearLayers();
      localStorage.setItem(KEY, '[{');
      drawTools.load();
      expect(drawTools.drawnItems.layers).to.be.empty;
    });

    it('serializes only the layers it draws', () => {
      expect(drawTools.serializeLayer({})).to.be.null;
    });
  });

  it('tells whether anything is drawn', () => {
    expect(drawTools.isEmpty()).to.be.true;
    localStorage.setItem(KEY, '[]');
    expect(drawTools.isEmpty()).to.be.true;
    localStorage.setItem(KEY, '[{}]');
    expect(drawTools.isEmpty()).to.be.false;
  });

  it('exports polygons as closed lines', () => {
    localStorage.setItem(KEY, JSON.stringify(items));

    expect(JSON.parse(drawTools.getDrawAsLines())).to.deep.equal([
      items[0],
      { color: '#00ff00', type: 'polyline', latLngs: [...items[1].latLngs, items[1].latLngs[0]] },
      items[2],
      items[3],
    ]);
  });

  describe('link of the standard Intel map', () => {
    it('has each line segment, polygons closed, and warns of what it leaves out', () => {
      drawTools.import(items);

      expect(drawTools.stockLink()).to.deep.equal({
        url: 'https://intel.ingress.com/?ll=1,2&z=15&pls=1,2,3,4_1,2,3,4_3,4,5,6_5,6,1,2',
        warnings: [
          'Note: polygons are exported as lines',
          'Warning: Circles cannot be exported to stock intel',
          'Warning: Markers cannot be exported to stock intel',
        ],
      });
    });

    it('warns of more than 40 segments and of unknown layers', () => {
      const latLngs = Array.from({ length: 42 }, (_, i) => [i, i]);
      drawTools.drawnItems.addLayer(new FakePolyline(latLngs, {}));
      drawTools.drawnItems.addLayer({});

      expect(drawTools.stockLink().warnings).to.deep.equal([
        'Warning: Stock intel may not work with more than 40 line segments - there are 41',
        'Warning: UNKNOWN ITEM TYPE',
      ]);
    });
  });

  describe('paste', () => {
    it('adds the lines of a link of the standard Intel map', () => {
      drawTools.import([items[3]]);

      expect(drawTools.promptImport('https://intel.ingress.com/?ll=1,2&pls=1,2,3,4_5,6,7,8&z=3')).to.equal('Imported 2 lines from the link');
      expect(stored().map((item) => [item.type, item.latLngs])).to.deep.equal([
        ['marker', undefined],
        [
          'polyline',
          [
            { lat: 1, lng: 2 },
            { lat: 3, lng: 4 },
          ],
        ],
        [
          'polyline',
          [
            { lat: 5, lng: 6 },
            { lat: 7, lng: 8 },
          ],
        ],
      ]);
      expect(drawTools.drawnItems.layers[1].options).to.equal(drawTools.lineOptions);
      expect(hooks).to.deep.equal([
        ['pluginDrawTools', { event: 'import' }],
        ['pluginDrawTools', { event: 'import' }],
      ]);
    });

    it('replaces what is drawn with the lines of a link when reset is on', () => {
      drawTools.import([items[3]]);
      drawTools.merge.status = false;

      drawTools.promptImport('intel.ingress.com/intel?pls=1,2,3,4');
      expect(stored().map((item) => item.type)).to.deep.equal(['polyline']);
    });

    it('refuses a link with a broken line', () => {
      expect(() => drawTools.promptImport('https://intel.ingress.com/?pls=1,2,3')).to.throw('Neither drawn items nor a link with drawn lines');
      expect(() => drawTools.promptImport('https://intel.ingress.com/?pls=1,2,3,x')).to.throw('Neither drawn items nor a link with drawn lines');
    });

    it('adds pasted items to the stored ones', () => {
      localStorage.setItem(KEY, JSON.stringify([items[0]]));
      drawTools.load();

      drawTools.promptImport(JSON.stringify([items[3]]));
      expect(stored()).to.deep.equal([items[0], items[3]]);
    });

    it('replaces the stored items when reset is on', () => {
      localStorage.setItem(KEY, JSON.stringify([items[0]]));
      drawTools.load();
      drawTools.merge.status = false;

      drawTools.promptImport(JSON.stringify([items[3]]));
      expect(stored()).to.deep.equal([items[3]]);
    });

    it('drops the text around pasted items', () => {
      drawTools.merge.status = false;

      drawTools.promptImport(`here: ${JSON.stringify([items[3]])} (from a chat)`);
      expect(stored()).to.deep.equal([items[3]]);
    });
  });

  it('names the files that hold no drawn items', () => {
    const report = drawTools.importFiles([
      { name: 'a.json', text: JSON.stringify([items[0]]) },
      { name: 'b.json', text: '"text"' },
    ]);

    expect(report).to.equal('Imported drawn items; no drawn items in b.json');
    expect(stored()).to.deep.equal([items[0]]);
  });

  describe('sync', () => {
    it('keys items by project and id, splitting at the last delimiter', () => {
      expect(drawTools.makeKey('MPE_x::y', 'id')).to.equal('MPE_x::y::id');
      expect(drawTools.parseKey('MPE_x::y::id')).to.deep.equal({ prefix: 'MPE_x::y', id: 'id' });
      expect(drawTools.parseKey('nothing')).to.be.null;
    });

    it('lists the default project and those of MPE', () => {
      expect(drawTools.getAllProjectKeys()).to.deep.equal([KEY]);
      window.plugin.mpe = { obj: { projects: { drawTools: { pj: ['MPE_plugin-draw-tools-layerA'] } } } };
      expect(drawTools.getAllProjectKeys()).to.deep.equal([KEY, 'MPE_plugin-draw-tools-layerA']);
    });

    it('gives stored items without an id one, in every project, and tells when the active one changed', () => {
      window.plugin.mpe = { obj: { projects: { drawTools: { pj: ['MPE_plugin-draw-tools-layerA'] } } } };
      localStorage.setItem(KEY, JSON.stringify([items[0]]));
      localStorage.setItem('MPE_plugin-draw-tools-layerA', JSON.stringify([{ type: 'marker' }, null]));

      expect(drawTools.seedItemMap()).to.be.false;
      expect(JSON.parse(localStorage.getItem('MPE_plugin-draw-tools-layerA'))).to.deep.equal([{ type: 'marker', id: 'id-1' }, null]);
      expect(drawTools.itemMap).to.deep.equal({
        [`${KEY}::a`]: items[0],
        'MPE_plugin-draw-tools-layerA::id-1': { type: 'marker', id: 'id-1' },
      });

      localStorage.setItem(KEY, JSON.stringify([{ type: 'marker' }]));
      expect(drawTools.seedItemMap()).to.be.true;
    });

    it('rebuilds every project from what sync brings', () => {
      window.plugin.mpe = { obj: { projects: { drawTools: { pj: ['MPE_plugin-draw-tools-layerA'] } } }, data: { scanStorageForOne: sinon.spy() } };
      localStorage.setItem('MPE_plugin-draw-tools-layerA', JSON.stringify([items[1]]));
      drawTools.itemMap = { [`${KEY}::a`]: items[0], 'MPE_plugin-draw-tools-layerB::d': items[3], broken: items[2] };
      drawTools.updateQueue = { x: true };

      drawTools.remoteCallback('drawTools', 'itemMap', null, false);
      expect(localStorage.getItem(KEY)).to.be.null;

      drawTools.remoteCallback('drawTools', 'itemMap', null, true);
      expect(stored()).to.deep.equal([items[0]]);
      expect(JSON.parse(localStorage.getItem('MPE_plugin-draw-tools-layerA'))).to.deep.equal([]);
      expect(JSON.parse(localStorage.getItem('MPE_plugin-draw-tools-layerB'))).to.deep.equal([items[3]]);
      expect(window.plugin.mpe.data.scanStorageForOne.calledWith('drawTools')).to.be.true;
      expect(drawTools.drawnItems.layers).to.have.length(1);
      expect(drawTools.updateQueue).to.deep.equal({});
    });

    it('drops the items of a project MPE no longer has', () => {
      drawTools.itemMap = { [`${KEY}::a`]: items[0], 'MPE_gone::b': items[1] };

      drawTools.reconcileAfterMpeChange({ data: { namespace: 'bookmarks' } });
      expect(Object.keys(drawTools.itemMap)).to.have.length(2);

      drawTools.reconcileAfterMpeChange({ event: 'delete', data: { namespace: 'drawTools' } });
      expect(Object.keys(drawTools.itemMap)).to.deep.equal([`${KEY}::a`]);
      expect(drawTools.updateQueue).to.deep.equal({ 'MPE_gone::b': true });
      expect(drawTools.delaySync.calledOnce).to.be.true;
    });

    it('sends the queue once sync is ready', () => {
      drawTools.delaySync.restore();
      const clock = sinon.useFakeTimers();
      window.plugin.sync = { updateMap: sinon.spy() };
      try {
        drawTools.enableSync = false;
        drawTools.updateQueue = { k: true };
        drawTools.syncInitialized('drawTools', 'other');
        expect(drawTools.enableSync).to.be.false;

        drawTools.syncInitialized('drawTools', 'itemMap');
        clock.tick(drawTools.SYNC_DELAY);
        expect(window.plugin.sync.updateMap.calledOnceWithExactly('drawTools', 'itemMap', ['k'])).to.be.true;
        expect(drawTools.updateQueue).to.deep.equal({});
      } finally {
        clock.restore();
        drawTools.enableSync = false;
      }
    });
  });
});
