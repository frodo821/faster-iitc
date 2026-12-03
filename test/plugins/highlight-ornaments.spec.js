import { describe, it } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

/* eslint-disable no-unused-expressions */

describe('highlight-ornaments', () => {
  const highlight = highlightersOf(runPlugin('highlight-ornaments').setup)['Ornaments (anomaly portals)'];
  const styles = window.plugin.highlightOrnaments.styles;

  it('shares its style on window.plugin', () => {
    expect(styles).to.deep.equal({ common: { fillColor: 'red', fillOpacity: 0.75 } });
  });

  it('marks portals with ornaments, with the common style itself', () => {
    const portal = fakePortal({ data: { ornaments: ['ap1'] } });
    highlight({ portal });
    expect(portal.setStyle.calledOnce).to.be.true;
    expect(portal.setStyle.args[0][0]).to.equal(styles.common);
  });

  it('leaves portals without ornaments', () => {
    [{ ornaments: [] }, {}].forEach((data) => {
      const portal = fakePortal({ data });
      highlight({ portal });
      expect(portal.setStyle.called).to.be.false;
    });
  });
});
