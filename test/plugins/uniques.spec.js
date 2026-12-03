import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { freshPlugin } from './_source.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};

const text = (plain) => ['TEXT', { plain }];
const player = (plain) => ['PLAYER', { plain }];
const portalAt = (latE6, lngE6) => ['PORTAL', { latE6, lngE6 }];
const message = (plextType, ...markup) => ['id', 0, { plext: { plextType, markup } }];

describe('uniques', () => {
  let uniques;
  let hooks;
  let replaced;

  // what setup registered for a hook
  const hook = (name) => hooks.filter(([event]) => event === name).map(([, callback]) => callback);

  before(() => {
    replaced = {
      portal: IITC.portal,
      addHook: window.addHook,
      runHooks: window.runHooks,
      portals: window.portals,
      selectedPortal: window.selectedPortal,
      sync: window.plugin.sync,
      portalslist: window.plugin.portalslist,
      missions: window.plugin.missions,
      confirm: globalThis.confirm,
      Storage: globalThis.Storage,
    };
    // the plugin checks the browser has localStorage
    globalThis.Storage = document.defaultView.Storage;
  });

  after(() => {
    IITC.portal = replaced.portal;
    Object.assign(window, {
      addHook: replaced.addHook,
      runHooks: replaced.runHooks,
      portals: replaced.portals,
      selectedPortal: replaced.selectedPortal,
    });
    Object.assign(window.plugin, { sync: replaced.sync, portalslist: replaced.portalslist, missions: replaced.missions });
    globalThis.confirm = replaced.confirm;
    globalThis.Storage = replaced.Storage;
    delete window.plugin.uniques;
    document.head.innerHTML = '';
  });

  beforeEach(async () => {
    localStorage.clear();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    hooks = [];
    window.addHook = (event, callback) => hooks.push([event, callback]);
    window.runHooks = sinon.spy();
    window.portals = {};
    window.selectedPortal = null;
    delete window.plugin.sync;
    delete window.plugin.portalslist;
    delete window.plugin.missions;
    IITC.portal = {
      highlighter: { add: sinon.spy(), resetAll: sinon.spy() },
      marker: { setStyle: sinon.spy() },
      findGuidByPositionE6: sinon.stub().returns(null),
    };
    const setup = await freshPlugin('uniques');
    uniques = window.plugin.uniques;
    setup();
  });

  afterEach(() => {
    sinon.restore();
  });

  it('sets up its style, highlighter and hooks', () => {
    expect(document.head.querySelector('style')).to.exist;
    expect(IITC.portal.highlighter.add.calledOnceWith('Uniques', uniques.highlighter)).to.be.true;
    expect(hook('portalDetailsUpdated')).to.deep.equal([uniques.onPortalDetailsUpdated]);
    expect(hook('publicChatDataAvailable')).to.deep.equal([uniques.onPublicChatDataAvailable]);
    expect(hook('plugin-missions-mission-changed')).to.deep.equal([uniques.onMissionChanged]);
    expect(hook('plugin-missions-loaded-mission')).to.deep.equal([uniques.onMissionLoaded]);
    // sync is not there yet
    expect(hook('pluginSyncReady')).to.deep.equal([uniques.registerFieldForSyncing]);
  });

  it('loads the stored uniques', async () => {
    localStorage.setItem('plugin-uniques-data', '{"a":{"visited":true,"captured":false}}');
    const setup = await freshPlugin('uniques');
    setup();
    expect(window.plugin.uniques.uniques).to.deep.equal({ a: { visited: true, captured: false } });
  });

  describe('marking portals', () => {
    it('marks a portal visited, and stores it with the queue for sync', () => {
      uniques.setPortalVisited('a');

      expect(uniques.uniques).to.deep.equal({ a: { visited: true, captured: false } });
      expect(localStorage.getItem('plugin-uniques-data')).to.equal('{"a":{"visited":true,"captured":false}}');
      expect(localStorage.getItem('plugin-uniques-data-queue')).to.equal('{"a":true}');
      expect(window.runHooks.calledOnceWith('pluginUniquesUpdateUniques', { guid: 'a' })).to.be.true;

      uniques.setPortalVisited('a');
      expect(window.runHooks.calledOnce).to.be.true;
    });

    it('marks a portal captured, and so visited', () => {
      uniques.setPortalVisited('a');
      uniques.setPortalCaptured('a');
      uniques.setPortalCaptured('b');

      expect(uniques.uniques).to.deep.equal({ a: { visited: true, captured: true }, b: { visited: true, captured: true } });
      expect(window.runHooks.callCount).to.equal(3);
      uniques.setPortalCaptured('b');
      expect(window.runHooks.callCount).to.equal(3);
    });

    it('unmarks a visited portal, and so captured too', () => {
      uniques.setPortalCaptured('a');
      uniques.updateVisited(false, 'a');
      expect(uniques.uniques.a).to.deep.equal({ visited: false, captured: false });

      uniques.updateVisited(true, 'a');
      expect(uniques.uniques.a).to.deep.equal({ visited: true, captured: false });
    });

    it('marks a portal captured, and unmarks it without unmarking visited', () => {
      uniques.updateCaptured(true, 'a');
      expect(uniques.uniques.a).to.deep.equal({ visited: true, captured: true });

      uniques.updateCaptured(false, 'a');
      expect(uniques.uniques.a).to.deep.equal({ visited: true, captured: false });
    });

    it('marks the selected portal when no portal is given', () => {
      window.selectedPortal = 's';
      uniques.updateCaptured(false);
      expect(uniques.uniques.s).to.deep.equal({ visited: false, captured: false });
      expect(window.runHooks.called).to.be.false;

      uniques.updateVisited(true);
      expect(uniques.uniques.s).to.deep.equal({ visited: true, captured: false });
    });

    it('ticks the boxes of the selected portal, and restyles it while highlighted', () => {
      document.body.innerHTML = uniques.contentHTML;
      window.selectedPortal = 'a';
      window.portals = { a: {} };

      uniques.setPortalCaptured('a');
      expect(document.getElementById('visited').checked).to.be.true;
      expect(document.getElementById('captured').checked).to.be.true;
      expect(IITC.portal.marker.setStyle.called).to.be.false;

      uniques.isHighlightActive = true;
      uniques.updateCaptured(false);
      expect(document.getElementById('visited').checked).to.be.true;
      expect(document.getElementById('captured').checked).to.be.false;
      expect(IITC.portal.marker.setStyle.calledOnceWith(window.portals.a, true)).to.be.true;
    });
  });

  describe('details of a portal', () => {
    const details = (owner, resonators = [], mods = []) => ({ portalDetails: { owner, resonators, mods } });

    beforeEach(() => {
      document.body.innerHTML = '<div id="portaldetails"><h3>title</h3><div class="imgpreview"></div><div class="mods"></div></div>';
      window.selectedPortal = 'a';
    });

    it('marks the portal captured when the agent owns it, and shows the boxes after the image', () => {
      uniques.onPortalDetailsUpdated(details('me'));

      expect(uniques.uniques.a).to.deep.equal({ visited: true, captured: true });
      expect([...document.getElementById('portaldetails').children].map((child) => child.id || child.className)).to.deep.equal([
        '',
        'imgpreview',
        'uniques-container',
        'mods',
      ]);
      expect(document.getElementById('visited').checked).to.be.true;
      expect(document.getElementById('captured').checked).to.be.true;
    });

    it('marks the portal visited for a resonator or a mod of the agent', () => {
      uniques.onPortalDetailsUpdated(details('other', [null, { owner: 'me' }]));
      expect(uniques.uniques.a).to.deep.equal({ visited: true, captured: false });

      window.selectedPortal = 'b';
      uniques.onPortalDetailsUpdated(details('other', [{ owner: 'other' }], [null, { owner: 'me' }]));
      expect(uniques.uniques.b).to.deep.equal({ visited: true, captured: false });

      window.selectedPortal = 'c';
      uniques.onPortalDetailsUpdated(details('other', [{ owner: 'other' }]));
      expect(uniques.uniques.c).to.be.undefined;
      expect(document.getElementById('visited').checked).to.be.false;
    });

    it('has boxes that mark the selected portal', () => {
      expect(uniques.contentHTML).to.contain('<input type="checkbox" id="visited" onclick="window.plugin.uniques.updateVisited(');
      expect(uniques.contentHTML).to.contain('<input type="checkbox" id="captured" onclick="window.plugin.uniques.updateCaptured(');
    });
  });

  describe('COMM', () => {
    const at = portalAt(1000, 2000);

    beforeEach(() => {
      // portals seen on the map are remembered by position
      hook('portalAdded')[0]({ portal: { options: { guid: 'p', data: { latE6: 1000, lngE6: 2000 } } } });
    });

    const messages = {
      'deployed an L8 Resonator': [message('SYSTEM_BROADCAST', player('me'), text(' deployed an '), text('L8'), text(' Resonator on '), at), 'visited'],
      'deployed a Resonator': [message('SYSTEM_BROADCAST', player('me'), text(' deployed a Resonator on '), at), 'visited'],
      captured: [message('SYSTEM_BROADCAST', player('me'), text(' captured '), at), 'captured'],
      linked: [message('SYSTEM_BROADCAST', player('me'), text(' linked '), at, text(' to '), portalAt(1, 1)), 'visited'],
      'resonator destroyed': [
        message('SYSTEM_NARROWCAST', text('Your '), text('L5'), text(' Resonator on '), at, text(' was destroyed by '), player('x')),
        'visited',
      ],
      'resonator decayed': [message('SYSTEM_NARROWCAST', text('Your '), text('L5'), text(' Resonator on '), at, text(' has decayed')), 'visited'],
      neutralized: [message('SYSTEM_NARROWCAST', text('Your Portal '), at, text(' neutralized by '), player('x')), 'visited'],
      'under attack': [message('SYSTEM_NARROWCAST', text('Your Portal '), at, text(' is under attack by '), player('x')), 'visited'],
    };

    for (const [name, [msg, mark]] of Object.entries(messages)) {
      it(`marks the portal ${mark} from "${name}"`, () => {
        uniques.onPublicChatDataAvailable({ result: [msg] });
        expect(uniques.uniques.p).to.deep.equal({ visited: true, captured: mark === 'captured' });
      });
    }

    it('ignores what other agents did', () => {
      uniques.onPublicChatDataAvailable({
        result: [message('SYSTEM_BROADCAST', player('other'), text(' captured '), at), message('PLAYER_GENERATED', player('me'), text(' captured '), at)],
      });
      expect(uniques.uniques).to.deep.equal({});
    });

    it('asks core for a portal it has not seen', () => {
      IITC.portal.findGuidByPositionE6.withArgs(5, 6).returns('q');
      uniques.onPublicChatDataAvailable({ result: [message('SYSTEM_BROADCAST', player('me'), text(' captured '), portalAt(5, 6)), messages.captured[0]] });
      expect(uniques.uniques).to.deep.equal({ q: { visited: true, captured: true }, p: { visited: true, captured: true } });
      expect(IITC.portal.findGuidByPositionE6.calledOnce).to.be.true;
    });

    it('forgets the portals seen longest ago when it has seen too many', () => {
      const clock = sinon.useFakeTimers({ now: 1000 });
      // seen again, now first
      hook('portalAdded')[0]({ portal: { options: { guid: 'p', data: { latE6: 1000, lngE6: 2000 } } } });
      for (let i = 0; i < 14998; i++) {
        clock.tick(1);
        hook('portalAdded')[0]({ portal: { options: { guid: `g${i}`, data: { latE6: i, lngE6: 0 } } } });
      }
      uniques.onPublicChatDataAvailable({ result: [messages.captured[0]] });
      expect(uniques.uniques.p).to.exist;
      expect(IITC.portal.findGuidByPositionE6.called).to.be.false;
      uniques.uniques = {};

      clock.tick(1);
      hook('portalAdded')[0]({ portal: { options: { guid: 'last', data: { latE6: -1, lngE6: 0 } } } });
      uniques.onPublicChatDataAvailable({ result: [message('SYSTEM_BROADCAST', player('me'), text(' captured '), portalAt(1000, 2000))] });
      // p was seen first, so it is gone; the newest 10000 stay
      expect(IITC.portal.findGuidByPositionE6.calledOnceWith(1000, 2000)).to.be.true;
      uniques.onPublicChatDataAvailable({ result: [message('SYSTEM_BROADCAST', player('me'), text(' captured '), portalAt(14997, 0))] });
      expect(uniques.uniques.g14997).to.exist;
      uniques.onPublicChatDataAvailable({ result: [message('SYSTEM_BROADCAST', player('me'), text(' captured '), portalAt(4998, 0))] });
      expect(uniques.uniques.g4998).to.be.undefined;
      uniques.onPublicChatDataAvailable({ result: [message('SYSTEM_BROADCAST', player('me'), text(' captured '), portalAt(4999, 0))] });
      expect(uniques.uniques.g4999).to.exist;
    });
  });

  describe('sync', () => {
    beforeEach(() => {
      window.plugin.sync = { registerMapForSync: sinon.spy(), updateMap: sinon.spy() };
    });

    it('registers its map once sync is ready', () => {
      hook('pluginSyncReady')[0]();
      expect(window.plugin.sync.registerMapForSync.calledOnceWith('uniques', 'uniques', uniques.syncCallback, uniques.syncInitialed)).to.be.true;
    });

    it('sends the queued portals a moment after sync is ready', () => {
      const clock = sinon.useFakeTimers();
      uniques.setPortalVisited('a');
      expect(window.plugin.sync.updateMap.called).to.be.false;

      uniques.syncInitialed('uniques', 'uniques');
      uniques.setPortalVisited('b');
      clock.tick(4999);
      expect(window.plugin.sync.updateMap.called).to.be.false;
      clock.tick(1);

      expect(window.plugin.sync.updateMap.calledOnceWith('uniques', 'uniques', ['a', 'b'])).to.be.true;
      expect(uniques.updateQueue).to.deep.equal({});
      expect(localStorage.getItem('plugin-uniques-data-queue')).to.equal('{}');
      expect(localStorage.getItem('plugin-uniques-data-updating-queue')).to.equal('{"a":true,"b":true}');
    });

    it('takes a portal off the queues once sent, or once changed elsewhere', () => {
      uniques.updatingQueue = { a: true };
      uniques.updateQueue = { b: true };
      uniques.uniques = { a: { visited: true, captured: false }, b: { visited: true, captured: true } };

      uniques.syncCallback('uniques', 'uniques', { isLocal: true, property: 'a' });
      expect(uniques.updatingQueue).to.deep.equal({});

      uniques.syncCallback('uniques', 'uniques', { isLocal: false, property: 'b' });
      expect(uniques.updateQueue).to.deep.equal({});
      expect(localStorage.getItem('plugin-uniques-data-queue')).to.equal('{}');
      expect(window.runHooks.alwaysCalledWith('pluginUniquesUpdateUniques', { guid: 'b' })).to.be.true;
      expect(localStorage.getItem('plugin-uniques-data')).to.equal(JSON.stringify(uniques.uniques));
    });

    it('refreshes everything after a full update', () => {
      window.selectedPortal = 'a';
      uniques.isHighlightActive = true;

      uniques.syncCallback('uniques', 'uniques', null, true);

      expect(window.runHooks.calledWith('pluginUniquesUpdateUniques', { guid: 'a' })).to.be.true;
      expect(window.runHooks.calledWith('pluginUniquesRefreshAll')).to.be.true;
      expect(IITC.portal.highlighter.resetAll.calledOnce).to.be.true;
    });

    it('stores and loads its fields', () => {
      uniques.updateQueue = null;
      localStorage.setItem('plugin-uniques-data-queue', '{}');
      uniques.storeLocal('updateQueue');
      expect(localStorage.getItem('plugin-uniques-data-queue')).to.be.null;
      uniques.storeLocal('nothing');

      localStorage.setItem('plugin-uniques-data-updating-queue', '{"x":true}');
      uniques.loadLocal('updatingQueue');
      expect(uniques.updatingQueue).to.deep.equal({ x: true });
      uniques.loadLocal('nothing');
    });
  });

  it('highlights portals not visited red, and visited ones yellow', () => {
    uniques.uniques = { v: { visited: true, captured: false }, c: { visited: true, captured: true }, n: { visited: false, captured: false } };
    const styleOf = (guid) => {
      const setStyle = sinon.spy();
      uniques.highlighter.highlight({ portal: { options: { ent: [guid] }, setStyle } });
      return setStyle.firstCall.args[0];
    };

    expect(styleOf('v')).to.deep.equal({ fillColor: 'yellow', fillOpacity: 0.6 });
    expect(styleOf('c')).to.deep.equal({});
    expect(styleOf('n')).to.deep.equal({ fillColor: 'red', fillOpacity: 0.5 });
    expect(styleOf('x')).to.deep.equal({ fillColor: 'red', fillOpacity: 0.7 });

    uniques.highlighter.setSelected(true);
    expect(uniques.isHighlightActive).to.be.true;
  });

  describe('portals list', () => {
    let field;

    beforeEach(() => {
      window.plugin.portalslist = { fields: [] };
      uniques.setupPortalsList();
      field = window.plugin.portalslist.fields[0];
      uniques.uniques = { v: { visited: true, captured: false }, c: { visited: true, captured: true } };
    });

    it('adds a column of boxes', () => {
      const cell = document.createElement('td');
      document.body.append(cell);
      field.format(cell, {}, 'c');

      expect(field.title).to.equal('Visit');
      expect(field.value({ options: { guid: 'c' } })).to.equal('c');
      expect(cell.outerHTML).to.equal(
        '<td class="portal-list-uniques">' +
          '<input type="checkbox" class="visited" title="Portal visited?" data-list-uniques="c">' +
          '<input type="checkbox" class="captured" title="Portal captured?" data-list-uniques="c"></td>'
      );
      expect([...cell.children].map((box) => box.checked)).to.deep.equal([true, true]);

      const visited = cell.children[0];
      visited.checked = false;
      visited.dispatchEvent(new document.defaultView.Event('change'));
      expect(uniques.uniques.c).to.deep.equal({ visited: false, captured: false });

      const captured = cell.children[1];
      captured.checked = true;
      captured.dispatchEvent(new document.defaultView.Event('change'));
      expect(uniques.uniques.c).to.deep.equal({ visited: true, captured: true });
    });

    it('sorts captured portals after visited ones', () => {
      expect([field.sort('c', 'v'), field.sort('v', 'c'), field.sort('v', 'v')]).to.deep.equal([1, -1, 0]);
      expect(field.sort('x', 'v')).to.equal(-1);
    });

    it('ticks the boxes again when the uniques change', () => {
      const cell = document.createElement('td');
      document.body.append(cell);
      field.format(cell, {}, 'v');
      uniques.uniques.v.captured = true;

      hook('pluginUniquesUpdateUniques')[0]({ guid: 'v' });
      expect([...cell.children].map((box) => box.checked)).to.deep.equal([true, true]);

      uniques.uniques = {};
      hook('pluginUniquesRefreshAll')[0]();
      expect([...cell.children].map((box) => box.checked)).to.deep.equal([false, false]);
    });
  });

  describe('missions', () => {
    const mission = {
      guid: 'm',
      title: 'Walk',
      waypoints: [{ portal: { guid: 'a' }, objectiveNum: 1 }, { portal: { guid: 'b' }, objectiveNum: 6 }, null, { portal: { guid: 'v' }, objectiveNum: 2 }],
    };

    beforeEach(() => {
      uniques.uniques = { v: { visited: true, captured: false } };
      window.plugin.missions = { checkedMissions: { m: true }, getMissionCache: () => mission };
    });

    it('marks the waypoints of a mission done visited, when confirmed', () => {
      globalThis.confirm = sinon.stub().returns(true);
      uniques.onMissionChanged({ local: true, mid: 'm' });

      expect(globalThis.confirm.firstCall.args[0]).to.contain('The mission Walk contains waypoints not yet marked as visited.');
      expect(Object.keys(uniques.uniques)).to.deep.equal(['v', 'a']);
    });

    it('marks nothing when not confirmed, nor for a mission not done', () => {
      globalThis.confirm = sinon.stub().returns(false);
      uniques.checkMissionWaypoints(mission);
      expect(Object.keys(uniques.uniques)).to.deep.equal(['v']);

      window.plugin.missions.checkedMissions = {};
      uniques.checkMissionWaypoints(mission);
      expect(globalThis.confirm.calledOnce).to.be.true;
    });

    it('checks a loaded mission a moment later', () => {
      const clock = sinon.useFakeTimers();
      globalThis.confirm = sinon.stub().returns(true);
      uniques.onMissionLoaded({ mission });
      expect(globalThis.confirm.called).to.be.false;
      clock.tick(0);
      expect(uniques.uniques.a).to.exist;
    });
  });
});
