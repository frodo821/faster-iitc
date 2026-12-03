import { describe, it, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

/* global IITC */

describe('highlight-hide-team', () => {
  const portalNamespace = IITC.portal;
  afterEach(() => {
    IITC.portal = portalNamespace;
    sinon.restore();
  });

  it('styles every portal as a neutral one', () => {
    const highlight = highlightersOf(runPlugin('highlight-hide-team').setup)['Hide portal ownership'];
    const style = { fillColor: 'neutral' };
    const getStyleOptions = sinon.stub().returns(style);
    IITC.portal = { marker: { getStyleOptions } };
    const portal = fakePortal({ team: window.TEAM_ENL, level: 7 });

    highlight({ portal });

    expect(getStyleOptions.args).to.deep.equal([[{ team: window.TEAM_NONE, level: 0 }]]);
    expect(portal.setStyle.args).to.deep.equal([[style]]);
  });
});
