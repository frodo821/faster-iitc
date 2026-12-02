import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap } from './_leaflet.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the filters API: IITC.filters, with which plugins hide portals, links and fields by their data, and
 * IITC.filters.FilterLayer, the Leaflet layer that turns a filter off while it is on the map.
 * Baseline: upstream (see ./deviations.js).
 */

const { L, window: win } = realLeaflet();

// FilterLayer extends L.Layer at load
let filters;
{
  const stubL = globalThis.L;
  globalThis.L = L;
  try {
    await import('../../core/code/filters.js');
  } finally {
    globalThis.L = stubL;
  }
  // kept here: other specs replace IITC.filters with a stub
  filters = IITC.filters;
}

const entity = (data, options = {}) => ({ options: { ...options, data } });

describe('boundary: IITC.filters', () => {
  let saved;

  beforeEach(() => {
    saved = { filters: IITC.filters, list: filters._filters };
    IITC.filters = filters;
    filters._filters = {};
  });

  afterEach(() => {
    sinon.restore();
    filters._filters = saved.list;
    IITC.filters = saved.filters;
  });

  it('has its functions, as plain functions of their arity', () => {
    const arity = {
      set: 2,
      has: 1,
      remove: 1,
      testFilter: 3,
      filterPortal: 1,
      filterLink: 1,
      filterField: 1,
      filterEntities: 0,
    };
    for (const [name, length] of Object.entries(arity)) {
      expect(filters[name], name).to.be.a('function');
      expect(filters[name].length, name).to.equal(length);
      expect(filters[name].prototype, name).to.be.an('object');
    }
    expect(Object.keys(filters)).to.have.members([...Object.keys(arity), '_filters', 'FilterLayer']);
  });

  describe('set, has, remove', () => {
    it('keeps each filter as given, under its name in _filters', () => {
      const desc = { portal: true, data: { team: 'E' } };
      expect(filters.has('a')).to.be.false;
      expect(filters.set('a', desc)).to.be.undefined;
      expect(filters._filters.a).to.equal(desc);
      expect(filters.has('a')).to.be.true;
      const list = [desc, { link: true }];
      filters.set('a', list);
      expect(filters._filters.a).to.equal(list);
    });

    it('reads and writes IITC.filters._filters, which plugins may replace', () => {
      filters._filters = { b: { portal: true } };
      expect(filters.has('b')).to.be.true;
      filters.set('c', { link: true });
      expect(Object.keys(filters._filters)).to.deep.equal(['b', 'c']);
    });

    it('has finds inherited names too', () => {
      expect(filters.has('toString')).to.be.true;
    });

    it('remove deletes the filter, and answers true even when there was none', () => {
      filters.set('a', { portal: true });
      expect(filters.remove('a')).to.be.true;
      expect(filters.has('a')).to.be.false;
      expect(filters.remove('a')).to.be.true;
    });
  });

  describe('testFilter', () => {
    const test = (filter, data, options) => filters.testFilter('portal', entity(data, options), filter);

    it('applies only to the types the filter names', () => {
      expect(filters.testFilter('portal', entity({}), { portal: true })).to.be.true;
      expect(filters.testFilter('link', entity({}), { portal: true })).to.be.false;
      expect(filters.testFilter('field', entity({}), { portal: true, link: true })).to.be.false;
      expect(filters.testFilter('field', entity({}), { field: 1 })).to.be.true;
      expect(filters.testFilter('portal', entity({}), {})).to.be.false;
    });

    it('asks the predicate, when there is one, and nothing else', () => {
      const pred = sinon.stub().returns('yes');
      const ent = entity({ team: 'R' });
      expect(filters.testFilter('portal', ent, { portal: true, data: { team: 'E' }, pred })).to.equal('yes');
      expect(pred.calledOnceWithExactly(ent)).to.be.true;
      expect(filters.testFilter('portal', ent, { portal: true, data: { team: 'R' }, pred: 'not a function' })).to.be.true;
    });

    it('matches values of the data, all properties of an object at any depth', () => {
      expect(test({ portal: true, data: { team: 'E' } }, { team: 'E', level: 3 })).to.be.true;
      expect(test({ portal: true, data: { team: 'E', level: 3 } }, { team: 'E', level: 4 })).to.be.false;
      expect(test({ portal: true, data: { history: { visited: true } } }, { history: { visited: true, captured: false } })).to.be.true;
      expect(test({ portal: true, data: { history: { visited: true } } }, { history: { visited: false } })).to.be.false;
      expect(test({ portal: true, data: { history: { visited: true } } }, { history: 1 })).to.be.false;
      expect(test({ portal: true, data: { missing: undefined } }, {})).to.be.true;
      expect(test({ portal: true, data: { team: null } }, { team: null })).to.be.true;
      expect(test({ portal: true, data: { level: '3' } }, { level: 3 })).to.be.false;
    });

    it('never matches an array value against a plain value or object', () => {
      expect(test({ portal: true, data: { ornaments: {} } }, { ornaments: [] })).to.be.false;
      expect(test({ portal: true, data: { ornaments: 'x' } }, { ornaments: ['x'] })).to.be.false;
    });

    it('matches options, and data, when both are given', () => {
      expect(test({ portal: true, options: { timestamp: 5 } }, {}, { timestamp: 5 })).to.be.true;
      expect(test({ portal: true, options: { timestamp: 5 } }, {}, { timestamp: 6 })).to.be.false;
      expect(test({ portal: true, data: { team: 'E' }, options: { timestamp: 5 } }, { team: 'R' }, { timestamp: 5 })).to.be.false;
      expect(test({ portal: true, data: { team: 'E' }, options: { timestamp: 5 } }, { team: 'E' }, { timestamp: 5 })).to.be.true;
    });

    it('takes data as an expression, too', () => {
      expect(test({ portal: true, data: ['not', { team: 'E' }] }, { team: 'R' })).to.be.true;
      expect(test({ portal: true, data: ['not', { team: 'E' }] }, { team: 'E' })).to.be.false;
    });

    describe('expressions', () => {
      const on = (exp, value) => test({ portal: true, data: { v: exp } }, { v: value });

      it('eq compares as a plain value', () => {
        expect(on(['eq', 3], 3)).to.be.true;
        expect(on(['eq', 3], 4)).to.be.false;
        expect(on(['eq', { a: 1 }], { a: 1, b: 2 })).to.be.true;
        expect(on(['eq', [3]], [3])).to.be.false;
      });

      it('or matches when one does, and never without a list', () => {
        expect(on(['or', [1, 4, 5]], 4)).to.be.true;
        expect(on(['or', [1, 4, 5]], 3)).to.be.false;
        expect(on(['or', []], 3)).to.be.false;
        expect(on(['or', 4], 4)).to.be.false;
      });

      it('and matches when all do, and always without a list', () => {
        const between = [
          'and',
          [
            ['>', 1],
            ['<', 5],
          ],
        ];
        expect(on(between, 3)).to.be.true;
        expect(on(between, 6)).to.be.false;
        expect(on(['and', 4], 3)).to.be.true;
        expect(on(['and', []], 3)).to.be.true;
      });

      it('some matches when an element does, only for arrays', () => {
        expect(on(['some', 'sc5_p'], ['a', 'sc5_p'])).to.be.true;
        expect(on(['some', 'sc5_p'], ['a'])).to.be.false;
        expect(on(['some', 'sc5_p'], 'sc5_p')).to.be.false;
        expect(on(['some', { owner: 'x' }], [{ owner: 'y' }, { owner: 'x' }])).to.be.true;
      });

      it('every matches when all elements do, and anything not an array', () => {
        expect(on(['every', { owner: 'x' }], [{ owner: 'x' }, { owner: 'x' }])).to.be.true;
        expect(on(['every', { owner: 'x' }], [{ owner: 'x' }, { owner: 'y' }])).to.be.false;
        expect(on(['every', { owner: 'x' }], [])).to.be.true;
        expect(on(['every', { owner: 'x' }], 'x')).to.be.true;
      });

      it('not inverts', () => {
        expect(on(['not', 3], 3)).to.be.false;
        expect(on(['not', 3], 4)).to.be.true;
        expect(on(['not', ['some', 1]], 1)).to.be.true;
      });

      it('compares numbers only', () => {
        expect(on(['==', 3], 3)).to.be.true;
        expect(on(['==', 3], 4)).to.be.false;
        expect(on(['<', 3], 2)).to.be.true;
        expect(on(['<', 3], 3)).to.be.false;
        expect(on(['<=', 3], 3)).to.be.true;
        expect(on(['<=', 3], 4)).to.be.false;
        expect(on(['>', 3], 4)).to.be.true;
        expect(on(['>', 3], 3)).to.be.false;
        expect(on(['>=', 3], 3)).to.be.true;
        expect(on(['>=', 3], 2)).to.be.false;
        expect(on(['<', 3], '2')).to.be.false;
        expect(on(['<', '3'], 2)).to.be.false;
        expect(on(['>', 3], undefined)).to.be.false;
      });

      it('never matches an unknown operator, nor an array not of two elements', () => {
        expect(on(['like', 3], 3)).to.be.false;
        expect(on([3], [3])).to.be.false;
        expect(on(['or', [3], 'extra'], 3)).to.be.false;
        expect(on([], [])).to.be.false;
      });

      it('nests', () => {
        const filter = { portal: true, data: ['not', { resonators: ['every', { owner: 'agent' }] }] };
        expect(test(filter, { resonators: [{ owner: 'agent' }, { owner: 'other' }] })).to.be.true;
        expect(test(filter, { resonators: [{ owner: 'agent' }] })).to.be.false;
        const levels = { portal: true, data: { level: ['or', [1, 4, 5]], health: ['>', 85] } };
        expect(test(levels, { level: 4, health: 90 })).to.be.true;
        expect(test(levels, { level: 4, health: 80 })).to.be.false;
        expect(test(levels, { level: 3, health: 90 })).to.be.false;
      });
    });
  });

  describe('filterPortal, filterLink, filterField', () => {
    it('match when any filter does, through IITC.filters.testFilter', () => {
      filters.set('enl', { portal: true, link: true, data: { team: 'E' } });
      filters.set('fields', { field: true });
      expect(filters.filterPortal(entity({ team: 'E' }))).to.be.true;
      expect(filters.filterPortal(entity({ team: 'R' }))).to.be.false;
      expect(filters.filterLink(entity({ team: 'E' }))).to.be.true;
      expect(filters.filterField(entity({ team: 'R' }))).to.be.true;

      const testFilter = sinon.stub(filters, 'testFilter').returns(false);
      const ent = entity({ team: 'E' });
      expect(filters.filterLink(ent)).to.be.false;
      expect(testFilter.args).to.deep.equal([
        ['link', ent, filters._filters.enl],
        ['link', ent, filters._filters.fields],
      ]);
    });

    it('take a list of filters as one filter each, but not a list in the list', () => {
      filters.set('links', [
        { link: true, data: { oGuid: 'g' } },
        { link: true, data: { dGuid: 'g' } },
      ]);
      expect(filters.filterLink(entity({ oGuid: 'g', dGuid: 'h' }))).to.be.true;
      expect(filters.filterLink(entity({ oGuid: 'h', dGuid: 'g' }))).to.be.true;
      expect(filters.filterLink(entity({ oGuid: 'h', dGuid: 'h' }))).to.be.false;
      filters.set('links', [[{ link: true }]]);
      expect(filters.filterLink(entity({}))).to.be.false;
    });

    it('match nothing without filters', () => {
      expect(filters.filterPortal(entity({}))).to.be.false;
      expect(filters.filterLink(entity({}))).to.be.false;
      expect(filters.filterField(entity({}))).to.be.false;
    });
  });

  describe('filterEntities', () => {
    let savedWindow;

    beforeEach(() => {
      savedWindow = { portals: window.portals, links: window.links, fields: window.fields, map: window.map };
    });
    afterEach(() => {
      Object.assign(window, savedWindow);
    });

    it('removes what the filters match from the map, and puts the rest on window.map', () => {
      window.map = { name: 'map' };
      const make = (team) => ({ ...entity({ team }), remove: sinon.spy(), addTo: sinon.spy() });
      window.portals = { p1: make('E'), p2: make('R') };
      window.links = { l1: make('E'), l2: make('R') };
      window.fields = { f1: make('E'), f2: make('R') };
      filters.set('enl', { portal: true, link: true, field: true, data: { team: 'E' } });

      expect(filters.filterEntities()).to.be.undefined;
      for (const list of [window.portals, window.links, window.fields]) {
        const [enl, res] = Object.values(list);
        expect(enl.remove.calledOnceWithExactly()).to.be.true;
        expect(enl.addTo.called).to.be.false;
        expect(res.addTo.calledOnceWithExactly(window.map)).to.be.true;
        expect(res.remove.called).to.be.false;
      }
    });

    it('asks IITC.filters.filterPortal, filterLink and filterField, which plugins may replace', () => {
      const ent = () => ({ remove: sinon.spy(), addTo: sinon.spy() });
      window.portals = { p: ent() };
      window.links = { l: ent() };
      window.fields = { f: ent() };
      sinon.stub(filters, 'filterPortal').returns(true);
      sinon.stub(filters, 'filterLink').returns(false);
      sinon.stub(filters, 'filterField').returns(true);
      filters.filterEntities();
      expect(filters.filterPortal.calledOnceWithExactly(window.portals.p)).to.be.true;
      expect(window.portals.p.remove.calledOnce).to.be.true;
      expect(window.links.l.addTo.calledOnce).to.be.true;
      expect(window.fields.f.remove.calledOnce).to.be.true;
    });
  });

  describe('FilterLayer', () => {
    let map;
    let stubL;

    beforeEach(() => {
      stubL = globalThis.L;
      globalThis.L = L;
      map = createMap(L, win);
      sinon.stub(filters, 'filterEntities');
    });
    afterEach(() => {
      map.remove();
      globalThis.L = stubL;
    });

    it('is a Leaflet layer class, with the methods of its prototype', () => {
      const { FilterLayer } = filters;
      expect(FilterLayer).to.be.a('function');
      expect(FilterLayer.length).to.equal(0);
      expect(FilterLayer.prototype).to.be.an.instanceOf(L.Layer);
      expect(JSON.stringify(FilterLayer.prototype.options)).to.equal('{"name":null,"filter":{}}');
      expect(Object.keys(FilterLayer.prototype)).to.include.members(['options', 'initialize', 'onAdd', 'onRemove']);
      expect(FilterLayer.prototype.initialize.length).to.equal(1);
      expect(FilterLayer.prototype.onAdd.length).to.equal(0);
      expect(FilterLayer.prototype.onRemove.length).to.equal(0);
    });

    it('sets its filter when made, unsets it on the map and sets it again off the map', () => {
      const filter = { portal: true, data: { team: 'E' } };
      const layer = new filters.FilterLayer({ name: 'enl', filter });
      expect(layer).to.be.an.instanceOf(L.Layer);
      expect(layer.options.name).to.equal('enl');
      expect(filters._filters.enl).to.equal(filter);
      expect(filters.filterEntities.called).to.be.false;

      layer.addTo(map);
      expect(filters.has('enl')).to.be.false;
      expect(filters.filterEntities.calledOnce).to.be.true;

      layer.remove();
      expect(filters._filters.enl).to.equal(filter);
      expect(filters.filterEntities.calledTwice).to.be.true;
    });

    it('goes through IITC.filters.set and remove', () => {
      const set = sinon.spy(filters, 'set');
      const remove = sinon.spy(filters, 'remove');
      const filter = { link: true };
      const layer = new filters.FilterLayer({ name: 'links', filter });
      expect(set.calledOnceWithExactly('links', filter)).to.be.true;
      layer.onAdd(map);
      expect(remove.calledOnceWithExactly('links')).to.be.true;
      layer.onRemove(map);
      expect(set.calledTwice).to.be.true;
    });

    it('can be made by a plugin extending it', () => {
      const Sub = filters.FilterLayer.extend({ extra: () => 1 });
      const layer = new Sub({ name: 'sub', filter: { field: true } });
      expect(filters._filters.sub).to.deep.equal({ field: true });
      expect(layer.extra()).to.equal(1);
    });
  });
});
