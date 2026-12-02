import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet } from './_leaflet.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the artifacts, as plugins see them: window.artifact, its requests of getArtifactPortals, the data
 * it keeps of the shards and targets, the artifactsUpdated hook, the portals it injects into map data, its layer
 * and its list.
 * Baseline: upstream.
 */

const { L } = realLeaflet();

before(async () => {
  await import('../../core/code/utils.js');
  await import('../../core/code/artifact.js');
});

const IMG = '//commondatastorage.googleapis.com/ingress.com/img/map_icons/marker_images/';

// the getArtifactPortals answer: entity arrays by guid, decoded here by a stand-in of decodeArray.portal
const ENTITIES = {
  target: ['target-ent'],
  shard: ['shard-ent'],
  both: ['both-ent'],
  gone: ['gone-ent'],
};
const DECODED = {
  'target-ent': { title: 'Target', latE6: 1000000, lngE6: 2000000, timestamp: 10, artifactBrief: { target: { jarvis: true }, fragment: {} } },
  'shard-ent': { title: 'Shard <b>', latE6: 3000000, lngE6: 4000000, timestamp: 20, artifactBrief: { target: {}, fragment: { jarvis: true } } },
  'both-ent': { title: 'Both', latE6: 5000000, lngE6: 6000000, timestamp: 30, artifactBrief: { target: { amar: true }, fragment: { amar: true } } },
  'gone-ent': { title: 'Gone', latE6: 0, lngE6: 0, timestamp: 40 },
};

describe('boundary: window.artifact', () => {
  let stubL;
  let saved;
  let fired;
  let clock;

  before(() => {
    stubL = globalThis.L;
    globalThis.L = L;
  });
  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    saved = {
      addHook: window.addHook,
      runHooks: window.runHooks,
      postAjax: window.postAjax,
      isIdle: window.isIdle,
      decodeArray: window.decodeArray,
      dialog: window.dialog,
      addResumeFunction: window.addResumeFunction,
      layerChooser: window.layerChooser,
      toolbox: IITC.toolbox,
    };
    fired = [];
    window.addHook = sinon.spy();
    window.runHooks = (event, data) => fired.push([event, data]);
    window.postAjax = sinon.spy();
    window.isIdle = () => false;
    window.decodeArray = { portal: sinon.spy((ent) => structuredClone(DECODED[ent[0]])) };
    window.dialog = sinon.spy();
    window.addResumeFunction = sinon.spy();
    window.layerChooser = { addOverlay: sinon.spy() };
    IITC.toolbox = { addButton: sinon.spy() };
    clock = sinon.useFakeTimers({ now: 1e12 + 1234, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    window.artifact.setup();
  });

  afterEach(() => {
    clock.restore();
    Object.assign(window, {
      addHook: saved.addHook,
      runHooks: saved.runHooks,
      postAjax: saved.postAjax,
      isIdle: saved.isIdle,
      decodeArray: saved.decodeArray,
      dialog: saved.dialog,
      addResumeFunction: saved.addResumeFunction,
      layerChooser: saved.layerChooser,
    });
    IITC.toolbox = saved.toolbox;
    sinon.restore();
  });

  const load = () => window.artifact.handleSuccess({ result: ENTITIES });

  describe('setup', () => {
    it('is a function, holding the artifact API', () => {
      expect(window.artifact).to.be.a('function');
      for (const name of [
        'setup',
        'requestData',
        'idleResume',
        'handleSuccess',
        'handleFailure',
        'processData',
        'clearData',
        'processResult',
        'getArtifactTypes',
        'isArtifact',
        'getArtifactEntities',
        'entityInject',
        'getInterestingPortals',
        'isInterestingPortal',
        'getPortalData',
        'updateLayer',
        'showArtifactList',
      ]) {
        expect(window.artifact[name], name).to.be.a('function');
      }
      expect(window.artifact).to.include({ REFRESH_JITTER: 120, REFRESH_SUCCESS: 3600, REFRESH_FAILURE: 120, idle: false });
    });

    it('adds its layer, its toolbox button, its resume function and its hook, and asks for data at once', () => {
      expect(window.artifact._layer).to.be.an.instanceof(L.LayerGroup);
      expect(window.layerChooser.addOverlay.calledOnceWithExactly(window.artifact._layer, 'Artifacts')).to.be.true;
      expect(
        IITC.toolbox.addButton.calledOnceWithExactly({
          id: 'artifacts-toolbox-link',
          label: 'Artifacts',
          title: 'Show artifact portal list',
          action: window.artifact.showArtifactList,
        })
      ).to.be.true;
      expect(window.addResumeFunction.calledOnceWithExactly(window.artifact.idleResume)).to.be.true;
      expect(window.addHook.calledOnceWithExactly('mapDataEntityInject', window.artifact.entityInject)).to.be.true;
      expect(window.artifact.getArtifactTypes()).to.deep.equal([]);

      expect(window.postAjax.called).to.be.false;
      clock.tick(1);
      expect(window.postAjax.calledOnceWithExactly('getArtifactPortals', {}, window.artifact.handleSuccess, window.artifact.handleFailure)).to.be.true;
    });
  });

  describe('requests', () => {
    it('waits while idle, and asks when resumed', () => {
      window.isIdle = () => true;
      window.artifact.requestData();
      expect(window.postAjax.called).to.be.false;
      expect(window.artifact.idle).to.be.true;

      window.isIdle = () => false;
      window.artifact.idleResume();
      expect(window.artifact.idle).to.be.false;
      expect(window.postAjax.calledOnce).to.be.true;

      window.artifact.idleResume();
      expect(window.postAjax.calledOnce).to.be.true;
    });

    it('asks again at the next full hour, plus a random delay, after a success', () => {
      clock.tick(1);
      window.postAjax.resetHistory();
      sinon.stub(Math, 'random').returns(0.5);
      load();
      const hour = 3600 * 1000;
      const now = Date.now();
      const next = Math.ceil(now / hour) * hour + 60 * 1000;
      clock.tick(next - now - 1);
      expect(window.postAjax.called).to.be.false;
      clock.tick(1);
      expect(window.postAjax.calledOnce).to.be.true;
    });

    it('asks again after two minutes on a failure', () => {
      clock.tick(1);
      window.postAjax.resetHistory();
      window.artifact.handleFailure();
      clock.tick(120 * 1000 - 1);
      expect(window.postAjax.called).to.be.false;
      clock.tick(1);
      expect(window.postAjax.calledOnce).to.be.true;
    });

    it('keeps its data when the answer is an error', () => {
      load();
      fired = [];
      window.artifact.processData({ error: 'oops' });
      window.artifact.processData({});
      expect(fired).to.deep.equal([]);
      expect(window.artifact.getArtifactTypes()).to.have.members(['jarvis', 'amar']);
    });
  });

  describe('data', () => {
    it('decodes the portals as summaries and keeps, by portal and type, whether it is a target or has shards', () => {
      load();
      expect(window.decodeArray.portal.args.map(([ent, kind]) => [ent[0], kind])).to.have.deep.members([
        ['target-ent', 'summary'],
        ['shard-ent', 'summary'],
        ['both-ent', 'summary'],
        ['gone-ent', 'summary'],
      ]);
      expect(window.artifact.portalInfo).to.deep.equal({
        target: { _data: DECODED['target-ent'], jarvis: { target: window.TEAM_NONE } },
        shard: { _data: DECODED['shard-ent'], jarvis: { fragments: true } },
        both: { _data: DECODED['both-ent'], amar: { target: window.TEAM_NONE, fragments: true } },
      });
      expect(window.artifact.artifactTypes).to.deep.equal({ jarvis: {}, amar: {} });
    });

    it('answers what plugins ask of it', () => {
      load();
      expect(window.artifact.getArtifactTypes()).to.deep.equal(['jarvis', 'amar']);
      expect(window.artifact.isArtifact('jarvis')).to.be.true;
      expect(window.artifact.isArtifact('other')).to.be.false;
      expect(window.artifact.getInterestingPortals()).to.deep.equal(['target', 'shard', 'both']);
      expect(window.artifact.isInterestingPortal('shard')).to.be.true;
      expect(window.artifact.isInterestingPortal('gone')).to.be.false;
      expect(window.artifact.getPortalData('both', 'amar')).to.deep.equal({ target: window.TEAM_NONE, fragments: true });
      expect(window.artifact.getPortalData('both', 'jarvis')).to.be.undefined;
      expect(window.artifact.getPortalData('none', 'jarvis')).to.be.undefined;
    });

    it('keeps the entities of the artifact portals, which it injects into map data as summaries', () => {
      load();
      const entities = [
        ['target', 10, ENTITIES.target],
        ['shard', 20, ENTITIES.shard],
        ['both', 30, ENTITIES.both],
      ];
      expect(window.artifact.entities).to.deep.equal(entities);
      expect(window.artifact.getArtifactEntities()).to.equal(window.artifact.entities);

      const callback = sinon.spy();
      window.artifact.entityInject({ callback });
      expect(callback.calledOnceWithExactly(window.artifact.entities, 'summary')).to.be.true;
    });

    it('fires artifactsUpdated with the entities before and after', () => {
      load();
      const first = window.artifact.entities;
      load();
      expect(fired.map(([event]) => event)).to.deep.equal(['artifactsUpdated', 'artifactsUpdated']);
      expect(fired[0][1].old).to.deep.equal([]);
      expect(fired[0][1].new).to.equal(first);
      expect(fired[1][1].old).to.equal(first);
      expect(fired[1][1].new).to.equal(window.artifact.entities);
      expect(window.artifact.entities).to.not.equal(first);
    });

    it('forgets everything with clearData', () => {
      load();
      window.artifact.clearData();
      expect(window.artifact.portalInfo).to.deep.equal({});
      expect(window.artifact.artifactTypes).to.deep.equal({});
      expect(window.artifact.entities).to.deep.equal([]);
    });
  });

  describe('layer', () => {
    it('draws a marker for each target and each portal with shards, not interactive', () => {
      load();
      const markers = window.artifact._layer.getLayers().map((m) => ({
        latlng: [m.getLatLng().lat, m.getLatLng().lng],
        ...m.options.icon.options,
        interactive: m.options.interactive,
        keyboard: m.options.keyboard,
        opacity: m.options.opacity,
      }));
      const target = (type, latlng) => ({
        latlng,
        iconUrl: IMG + type + '_shard_target.png',
        iconSize: [50, 50],
        iconAnchor: [25, 25],
        interactive: false,
        keyboard: false,
        opacity: 1,
      });
      const shard = (type, latlng) => ({
        latlng,
        iconUrl: IMG + type + '_shard.png',
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        interactive: false,
        keyboard: false,
        opacity: 0.6,
      });
      expect(markers).to.deep.equal([target('jarvis', [1, 2]), shard('jarvis', [3, 4]), target('amar', [5, 6])]);
    });

    it('is drawn anew on each update', () => {
      load();
      load();
      expect(window.artifact._layer.getLayers()).to.have.length(3);
    });
  });

  describe('list', () => {
    it('lists the portals of each type, targets first, in a dialog', () => {
      load();
      window.artifact.showArtifactList();

      expect(window.dialog.calledOnce).to.be.true;
      const { html, ...options } = window.dialog.firstCall.args[0];
      expect(options).to.deep.equal({
        title: 'Artifacts',
        id: 'iitc-artifacts',
        width: 400,
        position: { my: 'right center', at: 'center-60 center', of: window, collision: 'fit' },
      });
      expect(html).to.equal(
        '<div><b>Jarvis shards</b></div>' +
          '<table class="artifact artifact-jarvis"><tr><th>Portal</th><th>Details</th></tr>' +
          '<tr><td class="portal"><a onclick="IITC.portal.zoomToAndShow(\'target\',[1,2])">Target</a></td>' +
          '<td class="info"><span class="target">Target Portal</span> </td></tr>' +
          '<tr><td class="portal"><a onclick="IITC.portal.zoomToAndShow(\'shard\',[3,4])">Shard &lt;b&gt;</a></td>' +
          '<td class="info"><span class="fragments">shard: yes</span> </td></tr>' +
          '</table>' +
          '<hr><div><b>Amar shards</b></div>' +
          '<table class="artifact artifact-amar"><tr><th>Portal</th><th>Details</th></tr>' +
          '<tr><td class="portal"><a onclick="IITC.portal.zoomToAndShow(\'both\',[5,6])">Both</a></td>' +
          '<td class="info"><span class="target">Target Portal</span> <br><span class="fragments">shard: yes</span> </td></tr>' +
          '</table>'
      );
    });

    it('says when there are no artifacts', () => {
      window.artifact.showArtifactList();
      expect(window.dialog.firstCall.args[0].html).to.equal('<i>No artifacts at this time</i>');
    });
  });
});
