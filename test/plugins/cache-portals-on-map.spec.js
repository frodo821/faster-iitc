import { describe, it, before, after, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin } from './_run-plugin.js';

describe('cache-portals-on-map', () => {
  const addHook = window.addHook;
  let cache;

  before(() => {
    window.addHook = sinon.spy();
    runPlugin('cache-portals-on-map').setup();
    cache = window.plugin.cachePortalDetailsOnMap;
  });
  after(() => (window.addHook = addHook));
  afterEach(() => sinon.restore());

  it('listens to the details of portals, and injects them into the map data', () => {
    expect(window.addHook.args).to.deep.equal([
      ['portalDetailLoaded', cache.portalDetailLoaded],
      ['mapDataEntityInject', cache.entityInject],
    ]);
    expect(cache.MAX_AGE).to.equal(12 * 60 * 60);
  });

  it('keeps the details that loaded for 12 hours', () => {
    const clock = sinon.useFakeTimers({ now: 1e12, toFake: ['Date'] });
    cache.portalDetailLoaded({ success: true, guid: 'a', ent: ['a', 1, []] });
    cache.portalDetailLoaded({ success: false, guid: 'b', ent: ['b', 1, []] });
    clock.tick(6 * 60 * 60 * 1000);
    cache.portalDetailLoaded({ success: true, guid: 'c', ent: ['c', 2, []] });
    expect(Object.keys(cache.cache)).to.deep.equal(['a', 'c']);

    const callback = sinon.spy();
    cache.entityInject({ callback });
    expect(callback.args).to.deep.equal([
      [
        [
          ['a', 1, []],
          ['c', 2, []],
        ],
        'detailed',
      ],
    ]);

    clock.tick(6 * 60 * 60 * 1000 + 1);
    cache.entityInject({ callback });
    expect(callback.lastCall.args).to.deep.equal([[['c', 2, []]], 'detailed']);
    expect(Object.keys(cache.cache)).to.deep.equal(['c']);
  });
});
