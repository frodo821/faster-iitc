import { describe, it } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

describe('highlight-weakness', () => {
  const highlight = highlightersOf(runPlugin('highlight-weakness').setup)['Portal Weakness'];

  const styleOf = (options) => {
    const portal = fakePortal(options);
    highlight({ portal });
    return portal.setStyle.args;
  };

  it('leaves strong, neutral and unknown portals', () => {
    expect(styleOf({ data: { resCount: 8, health: 100 } })).to.deep.equal([]);
    expect(styleOf({ team: window.TEAM_NONE, data: { resCount: 0, health: 0 } })).to.deep.equal([]);
    expect(styleOf({ data: { health: 50 } })).to.deep.equal([]);
    expect(styleOf({ data: { resCount: 4 } })).to.deep.equal([]);
  });

  it('fills redder the weaker the portal is', () => {
    expect(styleOf({ data: { resCount: 8, health: 50 } })).to.deep.equal([[{ fillColor: 'red', fillOpacity: 0.5 * 0.85 + 0.15 }]]);
  });

  it('dashes the border, one hole per missing resonator', () => {
    expect(styleOf({ team: window.TEAM_MAC, data: { resCount: 6, health: 100 } })).to.deep.equal([
      [{ fillColor: 'red', fillOpacity: 0.25 * 0.85 + 0.15, dashArray: '1,4,1,4,100,0' }],
    ]);
    expect(styleOf({ data: { resCount: 0, health: 100 } })).to.deep.equal([
      [{ fillColor: 'red', fillOpacity: 1, dashArray: '1,4,1,4,1,4,1,4,1,4,1,4,1,4,1,4,100,0' }],
    ]);
  });
});
