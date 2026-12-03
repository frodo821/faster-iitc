import { describe, it } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

/* eslint-disable no-unused-expressions */

describe('highlight-level-color', () => {
  const highlight = highlightersOf(runPlugin('highlight-level-color').setup)['Level Color'];

  it('fills a portal with the color of its level', () => {
    [0, 3, 8].forEach((level) => {
      const portal = fakePortal({ data: { level } });
      highlight({ portal });
      expect(portal.setStyle.args, `L${level}`).to.deep.equal([[{ fillColor: window.COLORS_LVL[level], fillOpacity: 0.6 }]]);
    });
  });

  it('leaves a portal without a level', () => {
    const portal = fakePortal({ data: {} });
    highlight({ portal });
    expect(portal.setStyle.called).to.be.false;
  });
});
