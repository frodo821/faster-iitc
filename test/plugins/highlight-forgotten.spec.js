import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

/* eslint-disable no-unused-expressions */

const DAY = 24 * 60 * 60 * 1000;

describe('highlight-forgotten', () => {
  const highlight = highlightersOf(runPlugin('highlight-forgotten').setup)['Inactive Portals'];
  const now = 1000 * DAY;
  let clock;

  beforeEach(() => {
    clock = sinon.useFakeTimers({ now, toFake: ['Date'] });
  });
  afterEach(() => clock.restore());

  const styleAfter = (days) => {
    const portal = fakePortal({ timestamp: now - days * DAY });
    highlight({ portal });
    return portal.setStyle.args;
  };

  it('leaves portals changed within a week, or without a timestamp', () => {
    expect(styleAfter(6.9)).to.deep.equal([]);
    const portal = fakePortal({ timestamp: 0 });
    highlight({ portal });
    expect(portal.setStyle.called).to.be.false;
  });

  it('shades red from one week to one month, then tints to purple', () => {
    expect(styleAfter(7)).to.deep.equal([[{ fillColor: 'rgb(255,0,0)', fillOpacity: 0.15 }]]);
    expect(styleAfter(19)).to.deep.equal([[{ fillColor: 'rgb(255,0,0)', fillOpacity: (12 / 24) * 0.85 + 0.15 }]]);
    expect(styleAfter(31)).to.deep.equal([[{ fillColor: 'rgb(255,0,0)', fillOpacity: 1 }]]);
    expect(styleAfter(62)).to.deep.equal([[{ fillColor: 'rgb(255,0,128)', fillOpacity: 1 }]]);
    expect(styleAfter(400)).to.deep.equal([[{ fillColor: 'rgb(255,0,255)', fillOpacity: 1 }]]);
  });
});
