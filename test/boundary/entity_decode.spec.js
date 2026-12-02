import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of the decoding of entities from the network: window.decodeArray.portal and its deprecated
 * forms, and window.decodeArray.dataLen. Baseline: upstream (see ./deviations.js).
 */

let decodeArray;

// other specs put a stub in its place, so the real one is set for each test only
before(async () => {
  const stub = window.decodeArray;
  await import('../../core/code/entity_decode.js');
  decodeArray = window.decodeArray;
  window.decodeArray = stub;
});

const core = ['p', 'E', 35000000, 139000000];
const summary = [...core, 7, 85, 8, 'https://img', 'Portal', [], false, true, null, 1700000000000];
const mods = [['agent', 'Portal Shield', 'RARE', { MITIGATION: '40' }], null, null, null];
const resonators = [
  ['agent', 8, 6000],
  ['other', 7, 5000],
];
const detailed = [...summary, mods, resonators, 'owner', ['', '', []]];
const extended = [...detailed, 0b11];

describe('boundary: window.decodeArray', () => {
  let warn;
  let saved;

  beforeEach(() => {
    saved = window.decodeArray;
    window.decodeArray = decodeArray;
    warn = sinon.spy(globalThis.log, 'warn');
  });

  afterEach(() => {
    sinon.restore();
    window.decodeArray = saved;
  });

  it('is a function, with the expected lengths of each level of detail', () => {
    expect(decodeArray).to.be.a('function');
    expect(decodeArray.dataLen).to.deep.equal({
      core: [4],
      summary: [14],
      detailed: [19, 18],
      extended: [19, 14],
      anyknown: [4, 14, 18, 19],
    });
  });

  it('decodes a placeholder portal', () => {
    expect(decodeArray.portal(core)).to.deep.equal({ team: 'E', latE6: 35000000, lngE6: 139000000 });
    expect(warn.called).to.be.false;
  });

  it('decodes a summary', () => {
    const data = decodeArray.portal(summary, 'summary');
    expect(data).to.deep.equal({
      team: 'E',
      latE6: 35000000,
      lngE6: 139000000,
      level: 7,
      health: 85,
      resCount: 8,
      image: 'https://img',
      title: 'Portal',
      ornaments: [],
      mission: false,
      mission50plus: true,
      artifactBrief: null,
      timestamp: 1700000000000,
    });
    expect(Object.keys(data)).to.deep.equal([
      'team',
      'latE6',
      'lngE6',
      'level',
      'health',
      'resCount',
      'image',
      'title',
      'ornaments',
      'mission',
      'mission50plus',
      'artifactBrief',
      'timestamp',
    ]);
    expect(warn.called).to.be.false;
  });

  it('leaves out the fields the array does not have, rather than setting them undefined', () => {
    const sparse = summary.slice();
    sparse[7] = undefined;
    sparse[10] = undefined;
    const data = decodeArray.portal(sparse);
    expect(data).to.not.have.property('image');
    expect(data).to.not.have.property('mission');
    expect(data).to.have.property('title', 'Portal');
  });

  it('decodes the artifacts of a summary', () => {
    const withArtifacts = summary.slice();
    withArtifacts[12] = [[['shard']], [['target', 1]]];
    expect(decodeArray.portal(withArtifacts).artifactBrief).to.deep.equal({ fragment: { shard: [] }, target: { target: [1] } });
  });

  it('decodes details, with the history defaulting to none', () => {
    const data = decodeArray.portal(detailed, 'detailed');
    expect(data.mods).to.deep.equal([{ owner: 'agent', name: 'Portal Shield', rarity: 'RARE', stats: { MITIGATION: '40' } }, null, null, null]);
    expect(data.resonators).to.deep.equal([
      { owner: 'agent', level: 8, energy: 6000 },
      { owner: 'other', level: 7, energy: 5000 },
    ]);
    expect(data.owner).to.equal('owner');
    expect(data.artifactDetail).to.be.null;
    expect(data.history).to.deep.equal({ _raw: 0, visited: false, captured: false, scoutControlled: false });
    expect(warn.called).to.be.false;
  });

  it('decodes an artifact and the history of extended details', () => {
    const data = decodeArray.portal([...extended.slice(0, 17), ['jarvis', 'Jarvis Shard', [1, 2]], 0b111], 'extended');
    expect(data.artifactDetail).to.deep.equal({ type: 'jarvis', displayName: 'Jarvis Shard', fragments: [1, 2] });
    expect(data.history).to.deep.equal({ _raw: 7, visited: true, captured: true, scoutControlled: true });
    expect(Object.keys(data).slice(-5)).to.deep.equal(['mods', 'resonators', 'owner', 'artifactDetail', 'history']);
  });

  it('gives the history of a summary asked as extended', () => {
    const data = decodeArray.portal(summary, 'extended');
    expect(data.history).to.deep.equal({ _raw: 0, visited: false, captured: false, scoutControlled: false });
    expect(data).to.not.have.property('mods');
  });

  it('warns of unexpected lengths, missing details and inconsistent history', () => {
    decodeArray.portal(summary, 'detailed');
    expect(warn.calledWith('Unexpected portal data length: 14 (detailed)')).to.be.true;

    const noDetails = detailed.slice();
    noDetails[14] = null;
    const data = decodeArray.portal(noDetails, 'detailed');
    expect(warn.calledWith('Portal details missing')).to.be.true;
    expect(data).to.not.have.property('mods');

    decodeArray.portal([...detailed, 0b10]);
    expect(warn.calledWith('Inconsistent history data found in portal "Portal"')).to.be.true;
  });

  it('refuses what is not a portal, and warns of nothing given', () => {
    expect(() => decodeArray.portal(['r', 'E'])).to.throw('decodeArray.portal: not a portal');
    expect(decodeArray.portal(undefined)).to.be.undefined;
    expect(warn.calledWith('Argument not specified')).to.be.true;
  });

  it('keeps the deprecated portalSummary and portalDetail, through window.decodeArray.portal', () => {
    const portal = sinon.stub(decodeArray, 'portal').returns('decoded');
    expect(decodeArray.portalSummary(summary)).to.equal('decoded');
    expect(portal.calledWith(summary, 'summary')).to.be.true;
    expect(decodeArray.portalDetail(detailed)).to.equal('decoded');
    expect(portal.calledWith(detailed, 'detailed')).to.be.true;
  });
});
