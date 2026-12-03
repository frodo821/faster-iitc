import { describe, it } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

describe('highlight-needs-recharge', () => {
  const highlight = highlightersOf(runPlugin('highlight-needs-recharge').setup)['Needs Recharge (Health)'];

  const styleOf = (health, team) => {
    const portal = fakePortal({ team, data: { health } });
    highlight({ portal });
    return portal.setStyle.args;
  };

  it('leaves full, neutral and unknown portals', () => {
    expect(styleOf(100)).to.deep.equal([]);
    expect(styleOf(50, window.TEAM_NONE)).to.deep.equal([]);
    expect(styleOf(undefined)).to.deep.equal([]);
  });

  it('takes the style of the first condition below the health', () => {
    expect(styleOf(99)).to.deep.equal([[{ fillColor: 'yellow', fillOpacity: 0.5 }]]);
    expect(styleOf(85)).to.deep.equal([[{ fillColor: 'orange', fillOpacity: 0.5 }]]);
    expect(styleOf(61)).to.deep.equal([[{ fillColor: 'darkorange', fillOpacity: 0.5 }]]);
    expect(styleOf(50)).to.deep.equal([[{ fillColor: 'red', fillOpacity: 0.4 }]]);
    expect(styleOf(31)).to.deep.equal([[{ fillColor: 'red', fillOpacity: 0.6 }]]);
    expect(styleOf(20)).to.deep.equal([[{ fillColor: 'red', fillOpacity: 0.8 }]]);
    expect(styleOf(1)).to.deep.equal([[{ fillColor: 'magenta', fillOpacity: 1 }]]);
  });

  it('sets only the common style at no health, where no condition is below', () => {
    expect(styleOf(0)).to.deep.equal([[{}]]);
  });
});
