import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/missions.js');

const missions = window.plugin.missions;

// a mission as getMissionDetails gives it
const rawMission = () => [
  'mission.1c',
  'Tour 1',
  'A walk',
  'agent',
  'R',
  987654,
  3723000,
  42,
  2,
  [
    [false, 'portal.11', 'First', 1, 1, ['p', 'E', 1000000, 2000000]],
    [false, 'trip.12', 'Trip', 2, 7, ['f', 1001000, 2001000]],
    [true, 'portal.13', '', 1, 8, null],
  ],
  'https://image/mission',
];

describe('missions', () => {
  let replaced;
  let hooks;

  before(() => {
    replaced = { distanceTo: L.LatLng.prototype.distanceTo, bearingTo: L.LatLng.prototype.bearingTo };
    // flat distances in degrees, enough to tell the code adds them up
    L.LatLng.prototype.distanceTo = function (other) {
      return Math.hypot(this.lat - other.lat, this.lng - other.lng) * 100000;
    };
    L.LatLng.prototype.bearingTo = () => 45;
  });

  after(() => {
    L.LatLng.prototype.distanceTo = replaced.distanceTo;
    L.LatLng.prototype.bearingTo = replaced.bearingTo;
  });

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    hooks = [];
    replaced.window = {
      runHooks: window.runHooks,
      postAjax: window.postAjax,
      decodeArray: window.decodeArray,
      getTeam: window.getTeam,
      portals: window.portals,
      escapeHtmlSpecialChars: window.escapeHtmlSpecialChars,
      DIALOGS: window.DIALOGS,
    };
    replaced.portal = IITC.portal;
    replaced.distanceToPortal = window.plugin.distanceToPortal;
    replaced.sync = window.plugin.sync;
    delete window.plugin.distanceToPortal;
    delete window.plugin.sync;
    window.runHooks = (name, data) => hooks.push([name, data]);
    window.postAjax = sinon.stub();
    window.decodeArray = { portal: (data, kind) => ({ kind, team: data[1], latE6: data[2], lngE6: data[3], level: 5, resCount: 3, health: 80 }) };
    window.getTeam = (portal) => (portal.team === 'E' ? 2 : 1);
    window.portals = {};
    window.escapeHtmlSpecialChars = (text) => text.replace(/</g, '&lt;');
    window.DIALOGS = {};
    IITC.portal = { display: { makePermalink: (latlng) => `/?pll=${latlng.join(',')}` } };
    missions.loadData();
    missions.enableSync = false;
  });

  afterEach(() => {
    Object.assign(window, replaced.window);
    IITC.portal = replaced.portal;
    window.plugin.distanceToPortal = replaced.distanceToPortal;
    window.plugin.sync = replaced.sync;
    sinon.restore();
  });

  const answer = (result) => {
    const [, , success] = window.postAjax.lastCall.args;
    success({ result });
  };

  describe('loading from Intel', () => {
    it('decodes a mission and its waypoints, and caches it', () => {
      const callback = sinon.spy();
      missions.loadMission('mission.1c', callback);

      expect(window.postAjax.lastCall.args.slice(0, 2)).to.deep.equal(['getMissionDetails', { guid: 'mission.1c' }]);
      answer(rawMission());

      const mission = callback.firstCall.args[0];
      expect(mission).to.deep.equal({
        guid: 'mission.1c',
        title: 'Tour 1',
        description: 'A walk',
        authorNickname: 'agent',
        authorTeam: 'R',
        ratingE6: 987654,
        medianCompletionTimeMs: 3723000,
        numUniqueCompletedPlayers: 42,
        typeNum: 2,
        type: 'Non Sequential',
        waypoints: [
          {
            hidden: false,
            guid: 'portal.11',
            title: 'First',
            typeNum: 1,
            type: 'Portal',
            objectiveNum: 1,
            objective: 'Hack this Portal',
            portal: { kind: 'summary', team: 'E', latE6: 1000000, lngE6: 2000000, level: 5, resCount: 3, health: 80, guid: 'portal.11' },
          },
          {
            hidden: false,
            guid: 'trip.12',
            title: 'Trip',
            typeNum: 2,
            type: 'Field Trip',
            objectiveNum: 7,
            objective: 'View this Field Trip Waypoint',
            portal: { latE6: 1001000, lngE6: 2001000, title: 'Trip' },
          },
          { hidden: true, guid: 'portal.13', title: '', typeNum: 1, type: 'Portal', objectiveNum: 8, objective: 'Enter the Passphrase' },
        ],
        image: 'https://image/mission',
      });
      expect(hooks).to.deep.equal([['plugin-missions-loaded-mission', { mission }]]);
      const cache = JSON.parse(localStorage.getItem('plugins-missions-missioncache'));
      expect(cache['mission.1c'].data).to.deep.equal(mission);
      expect(cache['mission.1c'].time).to.be.a('number');
    });

    it('answers from the cache while it is fresh', () => {
      missions.cacheByMissionGuid['mission.1c'] = { time: Date.now(), data: { guid: 'mission.1c', waypoints: [] } };
      const callback = sinon.spy();

      missions.loadMission('mission.1c', callback);

      expect(window.postAjax.called).to.be.false;
      expect(callback.calledOnceWithExactly({ guid: 'mission.1c', waypoints: [] })).to.be.true;
    });

    it('fails on an empty answer', () => {
      const errorcallback = sinon.spy();
      missions.loadMission('mission.1c', sinon.spy(), errorcallback);
      answer([]);
      expect(errorcallback.calledOnceWithExactly('Invalid data')).to.be.true;
    });

    it('updates the portals of a cached mission from the map, keeping what the map does not know', () => {
      const portal = { guid: 'portal.11', latE6: 1, lngE6: 2, title: 'Old', level: 3 };
      missions.cacheByMissionGuid['mission.1c'] = { time: Date.now() - 3 * 60 * 1000, data: { guid: 'mission.1c', waypoints: [{ portal }, {}] } };
      window.portals['portal.11'] = { options: { data: { title: 'New', level: undefined, resCount: 8 } } };

      missions.getMissionCache('mission.1c');
      expect(portal.title).to.equal('Old');

      missions.getMissionCache('mission.1c', true);
      expect(portal).to.deep.equal({ guid: 'portal.11', latE6: 1, lngE6: 2, title: 'New', level: 3, resCount: 8 });
    });

    it('decodes the missions in bounds', () => {
      const callback = sinon.spy();
      const bounds = { getNorth: () => 1.5, getSouth: () => -1.5, getWest: () => 2.25, getEast: () => 3.0000004 };
      missions.loadMissionsInBounds(bounds, callback);

      expect(window.postAjax.lastCall.args.slice(0, 2)).to.deep.equal([
        'getTopMissionsInBounds',
        { northE6: 1500000, southE6: -1500000, westE6: 2250000, eastE6: 3000000 },
      ]);
      answer([['mission.1c', 'Tour 1', 'https://image', 900000, 60000]]);
      expect(callback.firstCall.args).to.deep.equal([
        [{ guid: 'mission.1c', title: 'Tour 1', image: 'https://image', ratingE6: 900000, medianCompletionTimeMs: 60000 }],
        'Missions in View',
      ]);
    });

    it('caches the missions of a portal', () => {
      const callback = sinon.spy();
      missions.loadPortalMissions('portal.11', callback);
      answer([['mission.1c', 'Tour 1', 'https://image', 900000, 60000]]);

      const summaries = callback.firstCall.args[0];
      expect(hooks).to.deep.equal([['plugin-missions-on-portal-loaded', { missions: summaries, portalguid: 'portal.11' }]]);
      expect(JSON.parse(localStorage.getItem('plugins-missions-portalcache'))['portal.11'].data).to.deep.equal(summaries);
      expect(missions.getPortalCache('portal.11')).to.equal(summaries);

      missions.loadPortalMissions('portal.11', callback);
      expect(window.postAjax.calledOnce).to.be.true;
      expect(callback.secondCall.args[0]).to.equal(summaries);
    });
  });

  describe('stored progress', () => {
    it('moves the old settings to their own keys', () => {
      localStorage.setItem('plugins-missions-settings', JSON.stringify({ checkedMissions: { m: true }, checkedWaypoints: { w: true } }));

      missions.loadData();

      expect(localStorage.getItem('plugins-missions-settings')).to.be.null;
      expect(missions.checkedMissions).to.deep.equal({ m: true });
      expect(missions.checkedWaypoints).to.deep.equal({ w: true });
      expect(missions.checkedMissionsUpdateQueue).to.deep.equal({});
    });

    it('stores the missions and waypoints checked, and what is to sync', () => {
      missions.toggleMission('m1');
      missions.toggleWaypoint('m1', 'm1-0-w');

      expect(JSON.parse(localStorage.getItem('plugins-missions-checkedMissions'))).to.deep.equal({ m1: true });
      expect(JSON.parse(localStorage.getItem('plugins-missions-checkedMissionsUpdateQueue'))).to.deep.equal({ m1: true });
      expect(JSON.parse(localStorage.getItem('plugins-missions-checkedWaypoints'))).to.deep.equal({ 'm1-0-w': true });
      expect(JSON.parse(localStorage.getItem('plugins-missions-checkedWaypointsUpdateQueue'))).to.deep.equal({ 'm1-0-w': true });
      expect(hooks).to.deep.equal([
        ['plugin-missions-mission-changed', { mid: 'm1', local: true }],
        ['plugin-missions-waypoint-changed', { mwpid: 'm1-0-w', local: true }],
      ]);

      missions.toggleMission('m1');
      missions.toggleWaypoint('m1', 'm1-0-w', true);
      expect(missions.checkedMissions).to.deep.equal({});
      expect(missions.checkedWaypoints).to.deep.equal({});
      expect(JSON.parse(localStorage.getItem('plugins-missions-checkedWaypoints'))).to.deep.equal({ 'm1-0-w': true });
    });

    it('sends the queues to sync after a delay', () => {
      const clock = sinon.useFakeTimers();
      window.plugin.sync = { updateMap: sinon.spy() };
      try {
        missions.syncInitialed('missions', 'checkedMissions');
        missions.checkedMissionsUpdatingQueue = { old: true };
        missions.toggleMission('m1');
        missions.toggleWaypoint('m1', 'w1');
        clock.tick(missions.SYNC_DELAY);

        expect(window.plugin.sync.updateMap.args).to.deep.equal([
          ['missions', 'checkedMissions', ['old', 'm1']],
          ['missions', 'checkedWaypoints', ['w1']],
        ]);
        expect(JSON.parse(localStorage.getItem('plugins-missions-checkedMissionsUpdatingQueue'))).to.deep.equal({ old: true, m1: true });
        expect(JSON.parse(localStorage.getItem('plugins-missions-checkedMissionsUpdateQueue'))).to.deep.equal({});
      } finally {
        clock.restore();
      }
    });

    it('takes changes from sync', () => {
      missions.checkedMissionsUpdatingQueue = { a: true };
      missions.checkedMissionsUpdateQueue = { b: true };
      missions.checkedMissions = { a: true, b: true };

      missions.syncCallback('missions', 'checkedMissions', { isLocal: true, property: 'a' }, false);
      expect(missions.checkedMissionsUpdatingQueue).to.deep.equal({});

      missions.syncCallback('missions', 'checkedMissions', { isLocal: false, property: 'b' }, false);
      expect(missions.checkedMissionsUpdateQueue).to.deep.equal({});
      expect(JSON.parse(localStorage.getItem('plugins-missions-checkedMissions'))).to.deep.equal({ a: true, b: true });

      missions.syncCallback('missions', 'checkedWaypoints', null, true);
      expect(hooks).to.deep.equal([
        ['plugin-missions-mission-changed', { mid: 'b', local: false }],
        ['plugin-missions-waypoints-refreshed', undefined],
      ]);
    });

    it('drops the older half and one more of a cache', () => {
      missions.cacheByPortalGuid = { a: { time: 3 }, b: { time: 1 }, c: { time: 4 }, d: { time: 2 } };
      missions.cleanupPortalCache();
      expect(Object.keys(missions.cacheByPortalGuid)).to.deep.equal(['c']);

      missions.cacheByMissionGuid = { a: { time: 3 }, b: { time: 1 }, c: { time: 2 } };
      missions.cleanupMissionCache();
      expect(Object.keys(missions.cacheByMissionGuid)).to.deep.equal(['a']);
    });
  });

  describe('rendering', () => {
    const summary = { guid: 'mission.1c', title: 'Tour 1', image: 'https://image', ratingE6: 987654, medianCompletionTimeMs: 3723000 };

    const decoded = () => {
      const callback = sinon.spy();
      missions.loadMission('mission.1c', callback);
      answer(rawMission());
      return callback.firstCall.args[0];
    };

    it('shows a summary of a mission not loaded yet', () => {
      missions.checkedMissions = { 'mission.1c': true };
      const container = missions.renderMissionSummary(summary);

      expect(container.outerHTML).to.equal(
        '<div class="plugin-mission-summary checked" data-mission_mid="mission.1c">' +
          '<img src="https://image"><a href="/mission/mission.1c">Tour 1</a><br>' +
          '<span class="plugin-mission-info time help" data-popover="Typical duration">' +
          '<img src="https://commondatastorage.googleapis.com/ingress.com/img/tm_icons/time.png">01h 02m 03s </span>' +
          '<span class="plugin-mission-info rating help" data-popover="Average rating">' +
          '<img src="https://commondatastorage.googleapis.com/ingress.com/img/tm_icons/like.png">98.76% </span>' +
          '</div>'
      );
    });

    it('shows the length, players and waypoints of a mission loaded', () => {
      decoded();
      const container = missions.renderMissionSummary(summary);

      expect(container.querySelector('.nickname').outerHTML).to.equal('<span class="nickname res">agent</span>');
      expect(container.querySelector('.length').textContent).to.equal('141.4m');
      expect(container.querySelector('.players').textContent).to.equal('42 ');
      expect(container.querySelector('.waypoints').title).to.equal('Non Sequential mission with 3 waypoints');
      expect(container.querySelector('.waypoints img').getAttribute('src')).to.equal('@include_img:images/mission-type-random.png@');
    });

    it('shows the distance and bearing to a mission', () => {
      const mission = decoded();
      window.plugin.distanceToPortal = { currentLoc: new L.LatLng(1, 2), formatDistance: (distance) => `${Math.round(distance)}m` };
      const container = document.createElement('span');
      container.textContent = 'old';

      missions.renderMissionDistance(mission, container);

      expect(container.textContent).to.equal('0m');
      const bearing = container.firstChild;
      expect(bearing.className).to.equal('portal-distance-bearing');
      expect(bearing.style.transform).to.equal('rotate(45deg)');
    });

    it('lists the waypoints, with their portals', () => {
      const mission = decoded();
      const details = missions.renderMission(mission);

      expect(details.querySelector('.description').textContent).to.equal('A walk');
      const items = details.querySelectorAll('li.plugin-mission-waypoint');
      expect(items).to.have.length(3);
      const indicator = items[0].querySelector('.plugin-mission-portal-indicator');
      expect(indicator.className).to.equal('plugin-mission-portal-indicator help enl');
      expect(indicator.dataset.popover).to.equal('Level:\t5\nResonators:\t3\nHealth:\t80%');
      expect(indicator.children).to.have.length(3);
      expect(items[0].querySelector('a.title').getAttribute('href')).to.equal('/?pll=1,2');
      expect(items[2].className).to.equal('plugin-mission-waypoint unavailable');
      expect(items[2].querySelector('.title').textContent).to.equal('Unknown');
      expect(items[2].querySelector('input').dataset.mission_mwpid).to.equal('mission.1c-2-portal.13');
    });

    it('marks missions and waypoints checked, by one and all', () => {
      document.body.innerHTML =
        '<div data-mission_mid="m1"></div><div data-mission_mid="m2" class="checked"></div>' +
        '<input type="checkbox" data-mission_mwpid="w1"><input type="checkbox" data-mission_mwpid="w2" checked>';
      const [m1, m2] = document.querySelectorAll('[data-mission_mid]');
      const [w1, w2] = document.querySelectorAll('[data-mission_mwpid]');

      missions.checkedMissions = { m1: true };
      missions.onMissionChanged({ mid: 'm1' });
      expect([m1.className, m2.className]).to.deep.equal(['checked', 'checked']);
      missions.onMissionsRefreshed();
      expect([m1.className, m2.className]).to.deep.equal(['checked', '']);

      missions.checkedWaypoints = { w1: true };
      missions.onWaypointChanged({ mwpid: 'w1' });
      expect([w1.checked, w2.checked]).to.deep.equal([true, true]);
      missions.onWaypointsRefreshed();
      expect([w1.checked, w2.checked]).to.deep.equal([true, false]);
    });

    it('adds a link to the missions of a portal that has some', () => {
      document.body.innerHTML = '<div class="linkdetails"></div>';
      const open = sinon.stub(missions, 'openPortalMissions');

      missions.onPortalDetailsUpdated({ portalDetails: {} });
      expect(document.querySelector('.linkdetails').innerHTML).to.equal('');

      missions.onPortalDetailsUpdated({ portalDetails: { mission: true } });
      expect(document.querySelector('.linkdetails').innerHTML).to.equal('<aside><a>Missions</a></aside>');

      document.querySelector('.linkdetails a').click();
      expect(open.calledOnce).to.be.true;
      expect(open.firstCall.thisValue).to.equal(missions);
    });
  });

  describe('mission list', () => {
    let dialogCalls;

    beforeEach(() => {
      dialogCalls = [];
      replaced.dialog = $.fn.dialog;
      $.fn.dialog = function (...args) {
        dialogCalls.push(args);
        return this;
      };
      replaced.map = { getSize: window.map.getSize };
      window.map.getSize = () => ({ y: 1000 });
    });

    afterEach(() => {
      $.fn.dialog = replaced.dialog;
      window.map.getSize = replaced.map.getSize;
    });

    it('shows the list in the open dialog, the button back to the missions in view only for a portal', () => {
      document.body.innerHTML =
        '<div class="ui-dialog"><button class="ui-dialog-titlebar-button-collapse"></button><div id="dialog-missionsList"><p>old</p></div></div><button id="in-view"></button>';
      const content = document.getElementById('dialog-missionsList');
      const button = document.getElementById('in-view');
      window.DIALOGS['dialog-missionsList'] = content;
      missions.fromPortalListToNormalListButton = button;
      missions.isMissionListCollapsed = true;
      const collapse = sinon.spy();
      document.querySelector('.ui-dialog-titlebar-button-collapse').addEventListener('click', collapse);
      sinon.stub(missions, 'resizeMissionList');

      missions.showMissionListDialog(
        [
          { guid: 'm2', title: 'Tour 10' },
          { guid: 'm1', title: 'tour 9' },
        ],
        'Missions at Home',
        true
      );

      expect(collapse.calledOnce).to.be.true;
      expect([...content.querySelectorAll('.plugin-mission-summary a')].map((a) => a.textContent)).to.deep.equal(['tour 9', 'Tour 10']);
      expect(content.querySelector('p')).to.be.null;
      expect(dialogCalls).to.deep.equal([[{ title: 'Missions at Home' }]]);
      expect(button.style.display).to.equal('');
      expect(missions.isShowingPortalList).to.be.true;

      missions.isMissionListCollapsed = false;
      missions.showMissionListDialog([], 'Missions in View', false);
      expect(collapse.calledOnce).to.be.true;
      expect(button.style.display).to.equal('none');

      missions.showMissionListDialog([], 'Missions in View', true);
      expect(button.style.display).to.equal('');
    });
  });

  describe('search', () => {
    it('finds missions by title or description, once each', () => {
      const results = [];
      const query = { term: 'walk', results, addResult: (result) => results.push(result) };
      const mission = { guid: 'm1', title: 'Tour <1>', description: 'A walk', typeNum: 1 };

      missions.addMissionsToQuery(query, [mission, { guid: 'm2', title: 'Run' }]);
      missions.addMissionsToQuery(query, [mission]);

      expect(results).to.have.length(1);
      expect(results[0]).to.include({
        title: 'Tour &lt;1>',
        description: 'Recently viewed mission: <small class="plugin-mission-search-result-desc">A walk</small>',
        icon: '@include_img:images/mission-type-sequential.png@',
        mission,
        layer: null,
      });
    });
  });
});
