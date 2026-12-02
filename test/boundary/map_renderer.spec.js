import { readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import { realLeaflet, createMap } from './_leaflet.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the map data renderer, as plugins see it: the entities in `window.portals`, `window.links` and
 * `window.fields`, the data and options of their layers, the placeholder portals at link ends and field corners,
 * and the hooks that announce entities added and removed during a render pass.
 * Portal markers, entity decoding, filters, ornaments and artifacts are stand-ins; Leaflet is real.
 * Baseline: upstream (see ./deviations.js).
 */

const { L, window: win } = realLeaflet();
// links and fields are geodesic, as the core loads them (core/external/L.Geodesic.js)
if (!L.geodesicPolyline) win.eval(readFileSync(new URL('../../core/external/L.Geodesic.js', import.meta.url), 'utf8'));

let Renderer;
before(async () => {
  const stubL = globalThis.L;
  globalThis.L = L;
  try {
    await import('../../core/code/map.js');
    await import('../../core/code/map_renderer.js');
  } finally {
    globalThis.L = stubL;
  }
  // kept here: other specs replace IITC.map when they load core/code/map.js
  Renderer = IITC.map.Renderer;
});

const TEAMS = { N: 0, R: 1, E: 2, M: 3 };

// a portal marker as plugins see it: a circle marker with the decoded data, and the update rules of
// core/code/portal_marker.js for placeholders and newer data
const createMarker = (latlng, data) => {
  const marker = L.circleMarker(latlng, { radius: 5, interactive: false, guid: data.guid, timestamp: data.timestamp, data, team: TEAMS[data.team] });
  marker.getDetails = () => marker.options.data;
  marker.willUpdate = (details) => {
    const old = marker.options.data;
    if (details.level === undefined) return old.timestamp < details.timestamp && old.team !== details.team;
    return old.timestamp < details.timestamp || old.level === undefined;
  };
  marker.updateDetails = (details) => {
    marker.options.data = details;
    marker.options.timestamp = details.timestamp;
    marker.setLatLng(L.latLng(details.latE6 / 1e6, details.lngE6 / 1e6));
  };
  return marker;
};

// [guid, timestamp, ['p', team, latE6, lngE6, level]]
const decodePortal = (a, details) => {
  const data = { team: a[1], latE6: a[2], lngE6: a[3] };
  if (a.length > 4) data.level = a[4];
  data.details = details;
  return data;
};

const HEX = '0123456789abcdef0123456789abcdef';
const portalEnt = (guid, time, lat, lng, team = 'E', level = 5) => [guid, time, ['p', team, lat * 1e6, lng * 1e6, level]];
const linkEnt = (guid, time, o, d, team = 'E') => [guid, time, ['e', team, o.guid, o.lat * 1e6, o.lng * 1e6, d.guid, d.lat * 1e6, d.lng * 1e6]];
const fieldEnt = (guid, time, corners, team = 'E') => [guid, time, ['r', team, corners.map((c) => [c.guid, c.lat * 1e6, c.lng * 1e6])]];

const A = { guid: 'a.16', lat: 36.1, lng: 140.1 };
const B = { guid: 'b.16', lat: 36.11, lng: 140.12 };
const C = { guid: 'c.16', lat: 36.12, lng: 140.1 };
const FAR = { guid: 'far.16', lat: 10, lng: 10 };

describe('boundary: map data renderer', () => {
  let saved;
  let savedIITC;
  let stubL;
  let map;
  let renderer;
  let hooks;
  let filtered;

  before(() => {
    stubL = globalThis.L;
    globalThis.L = L;
    saved = {};
    for (const key of ['map', 'portals', 'links', 'fields', 'selectedPortal', 'runHooks', 'decodeArray', 'teamStringToId', 'COLORS', 'ornaments', 'artifact']) {
      saved[key] = window[key];
    }
    savedIITC = { portal: IITC.portal, filters: IITC.filters };
  });
  after(() => {
    globalThis.L = stubL;
    Object.assign(window, saved);
    Object.assign(IITC, savedIITC);
  });

  beforeEach(() => {
    map = createMap(L, win, { width: 800, height: 600, center: [36.1, 140.1], zoom: 13 });
    window.map = map;
    window.portals = {};
    window.links = {};
    window.fields = {};
    window.selectedPortal = null;
    hooks = [];
    window.runHooks = (name, data) => hooks.push([name, data]);
    window.decodeArray = { portal: decodePortal };
    window.teamStringToId = (team) => TEAMS[team] ?? 0;
    window.COLORS = ['#ff6600', '#0088ff', '#03dc03', '#ff0028'];
    window.ornaments = { addPortal() {}, removePortal() {}, reload() {} };
    window.artifact = { isInterestingPortal: () => false, getInterestingPortals: () => [] };
    filtered = { portal: () => false, link: () => false, field: () => false };
    IITC.filters = { filterPortal: (p) => filtered.portal(p), filterLink: (l) => filtered.link(l), filterField: (f) => filtered.field(f) };
    IITC.portal = {
      marker: { create: createMarker, scale: () => 1 },
      details: { isFresh: () => false, get: () => undefined, remove() {}, dropIfOlder: () => undefined },
      display: { renderDetails() {} },
      highlighter: { resetAll() {} },
    };

    renderer = new Renderer();
    renderer.startRenderPass(map.getBounds());
    hooks = [];
  });
  afterEach(() => {
    map.remove();
  });

  const names = () => hooks.map(([name]) => name);
  const hooksOf = (name) => hooks.filter(([n]) => n === name).map(([, data]) => data);

  it('adds the fields, then the links, then the portals of a batch, each announced by its hook', () => {
    renderer.processGameEntities([portalEnt('p.16', 100, 36.105, 140.105), linkEnt('l.9', 100, A, B), fieldEnt('f.b', 100, [A, B, C])], 'extended');

    expect(names().indexOf('fieldAdded')).to.be.below(names().indexOf('linkAdded'));
    expect(hooksOf('fieldAdded')[0].field).to.equal(window.fields['f.b']);
    expect(hooksOf('linkAdded')[0].link).to.equal(window.links['l.9']);
    const last = hooks[hooks.length - 1];
    expect(last[0]).to.equal('portalAdded');
    expect(last[1].portal).to.equal(window.portals['p.16']);
    for (const layer of [window.fields['f.b'], window.links['l.9'], window.portals['p.16']]) expect(map.hasLayer(layer)).to.be.true;
  });

  it('gives links their data, guid, timestamp and team, between their two portals', () => {
    renderer.processGameEntities([linkEnt('l.9', 100, A, B)]);
    const link = window.links['l.9'];
    expect(link.options.data).to.deep.equal({
      timestamp: 100,
      team: 'E',
      oGuid: A.guid,
      oLatE6: A.lat * 1e6,
      oLngE6: A.lng * 1e6,
      dGuid: B.guid,
      dLatE6: B.lat * 1e6,
      dLngE6: B.lng * 1e6,
    });
    expect(link.options.guid).to.equal('l.9');
    expect(link.options.timestamp).to.equal(100);
    expect(link.options.team).to.equal(TEAMS.E);
    expect(link.options.ent[0]).to.equal('l.9');
    const ends = link.getLatLngs();
    expect([ends[0].lat, ends[0].lng]).to.deep.equal([A.lat, A.lng]);
    expect([ends[ends.length - 1].lat, ends[ends.length - 1].lng]).to.deep.equal([B.lat, B.lng]);
  });

  it('gives fields their data, guid, timestamp and team, with their three corners', () => {
    renderer.processGameEntities([fieldEnt('f.b', 100, [A, B, C])]);
    const field = window.fields['f.b'];
    expect(field.options.data).to.deep.equal({
      timestamp: 100,
      team: 'E',
      points: [A, B, C].map((c) => ({ guid: c.guid, latE6: c.lat * 1e6, lngE6: c.lng * 1e6 })),
    });
    expect(field.options.guid).to.equal('f.b');
    expect(field.options.timestamp).to.equal(100);
    expect(field.options.team).to.equal(TEAMS.E);
  });

  it('creates placeholder portals at the ends of links and the corners of fields', () => {
    renderer.processGameEntities([linkEnt('l.9', 100, A, B), fieldEnt('f.b', 100, [A, B, C])]);
    expect(Object.keys(window.portals).sort()).to.deep.equal([A.guid, B.guid, C.guid].sort());
    const a = window.portals[A.guid].options.data;
    expect(a).to.include({ guid: A.guid, team: 'E', latE6: A.lat * 1e6, lngE6: A.lng * 1e6, details: 'core' });
    expect(a.level).to.be.undefined;
    expect(hooksOf('portalAdded').map((data) => data.portal.options.guid)).to.include.members([A.guid, B.guid, C.guid]);
  });

  it('updates a placeholder portal with the full entity, announcing the data it had', () => {
    renderer.processGameEntities([linkEnt('l.9', 100, A, B)]);
    const placeholder = window.portals[A.guid];
    hooks = [];
    renderer.processGameEntities([portalEnt(A.guid, 200, A.lat, A.lng)], 'extended');
    expect(window.portals[A.guid]).to.equal(placeholder);
    expect(placeholder.options.data.level).to.equal(5);
    const [added] = hooksOf('portalAdded');
    expect(added.portal).to.equal(placeholder);
    expect(added.previousData).to.include({ guid: A.guid, timestamp: 100 });
    expect(added.previousData.level).to.be.undefined;
  });

  it('leaves out the links Niantic fakes from fields', () => {
    renderer.processGameEntities([linkEnt(`${HEX}.b_ab`, 100, A, B), linkEnt(`${HEX}.b_bc`, 100, B, C)]);
    expect(window.links).to.deep.equal({});
    expect(names()).not.to.include('linkAdded');
  });

  it('keeps a link for data as old as its own, and replaces it for newer data', () => {
    renderer.processGameEntities([linkEnt('l.9', 100, A, B)]);
    const first = window.links['l.9'];
    hooks = [];
    renderer.processGameEntities([linkEnt('l.9', 100, A, B), linkEnt('l.9', 50, A, B)]);
    expect(window.links['l.9']).to.equal(first);
    expect(names().filter((name) => name.startsWith('link'))).to.deep.equal([]);

    renderer.processGameEntities([linkEnt('l.9', 200, A, B)]);
    expect(names().filter((name) => name.startsWith('link'))).to.deep.equal(['linkRemoved', 'linkAdded']);
    expect(hooksOf('linkRemoved')[0]).to.deep.equal({ link: first, data: first.options.data });
    expect(window.links['l.9']).not.to.equal(first);
    expect(window.links['l.9'].options.timestamp).to.equal(200);
    expect(map.hasLayer(first)).to.be.false;
  });

  it('removes deleted entities with their hooks, and adds none of them again in the same pass', () => {
    renderer.processGameEntities([portalEnt('p.16', 100, 36.105, 140.105), linkEnt('l.9', 100, A, B), fieldEnt('f.b', 100, [A, B, C])]);
    const portal = window.portals['p.16'];
    const link = window.links['l.9'];
    const field = window.fields['f.b'];
    hooks = [];
    renderer.processDeletedGameEntityGuids(['p.16', 'l.9', 'f.b']);
    expect(window.portals['p.16']).to.be.undefined;
    expect(window.links['l.9']).to.be.undefined;
    expect(window.fields['f.b']).to.be.undefined;
    expect(hooksOf('portalRemoved')).to.deep.equal([{ portal, data: portal.options.data }]);
    expect(hooksOf('linkRemoved')).to.deep.equal([{ link, data: link.options.data }]);
    expect(hooksOf('fieldRemoved')).to.deep.equal([{ field, data: field.options.data }]);
    for (const layer of [portal, link, field]) expect(map.hasLayer(layer)).to.be.false;

    hooks = [];
    renderer.processGameEntities([portalEnt('p.16', 300, 36.105, 140.105), linkEnt('l.9', 300, A, B), fieldEnt('f.b', 300, [A, B, C])]);
    expect(window.portals['p.16']).to.be.undefined;
    expect(window.links['l.9']).to.be.undefined;
    expect(window.fields['f.b']).to.be.undefined;
  });

  it('removes at the end of a pass what the pass did not see, except the selected portal', () => {
    renderer.processGameEntities([
      portalEnt('p.16', 100, 36.105, 140.105),
      portalEnt('q.16', 100, 36.106, 140.106),
      linkEnt('l.9', 100, A, B),
      fieldEnt('f.b', 100, [A, B, C]),
    ]);
    window.selectedPortal = 'q.16';

    renderer.startRenderPass(map.getBounds());
    renderer.processGameEntities([portalEnt(A.guid, 200, A.lat, A.lng)]);
    hooks = [];
    renderer.endRenderPass();

    expect(Object.keys(window.portals).sort()).to.deep.equal([A.guid, 'q.16']);
    expect(window.links).to.deep.equal({});
    expect(window.fields).to.deep.equal({});
    expect(hooksOf('portalRemoved').map((data) => data.portal.options.guid)).to.have.members(['p.16', B.guid, C.guid]);
    expect(hooksOf('linkRemoved')).to.have.length(1);
    expect(hooksOf('fieldRemoved')).to.have.length(1);
  });

  it('drops links and fields out of the bounds of a new pass, and takes portals out of it off the map', () => {
    renderer.processGameEntities([linkEnt('near.9', 100, A, B), linkEnt('far.9', 100, FAR, { ...FAR, guid: 'far2.16', lng: 10.01 })]);
    const far = window.portals[FAR.guid];
    hooks = [];
    renderer.startRenderPass(map.getBounds());
    expect(Object.keys(window.links)).to.deep.equal(['near.9']);
    expect(hooksOf('linkRemoved').map((data) => data.link.options.guid)).to.deep.equal(['far.9']);
    // portals stay known until the pass ends
    expect(window.portals[FAR.guid]).to.equal(far);
    expect(map.hasLayer(far)).to.be.false;
    expect(map.hasLayer(window.portals[A.guid])).to.be.true;
  });

  it('keeps filtered entities known, but off the map', () => {
    filtered.link = () => true;
    filtered.portal = (p) => p.options.guid === B.guid;
    renderer.processGameEntities([linkEnt('l.9', 100, A, B)]);
    expect(window.links['l.9']).to.exist;
    expect(map.hasLayer(window.links['l.9'])).to.be.false;
    expect(map.hasLayer(window.portals[A.guid])).to.be.true;
    expect(map.hasLayer(window.portals[B.guid])).to.be.false;
  });
});
