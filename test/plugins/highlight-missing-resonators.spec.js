import { describe, it } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

describe('highlight-missing-resonators', () => {
  const highlight = highlightersOf(runPlugin('highlight-missing-resonators').setup)['Portals Missing Resonators'];
  const styles = window.plugin.highlightMissingResonators.styles;

  const styleOf = (options) => {
    const portal = fakePortal(options);
    highlight({ portal });
    return portal.setStyle.args;
  };

  it('leaves full, neutral and unknown portals', () => {
    expect(styleOf({ data: { resCount: 8 } })).to.deep.equal([]);
    expect(styleOf({ team: window.TEAM_NONE, data: { resCount: 0 } })).to.deep.equal([]);
    expect(styleOf({ data: {} })).to.deep.equal([]);
  });

  it('fills by the share of missing resonators, with a hole in the border for each', () => {
    const args = styleOf({ data: { resCount: 5 } });
    expect(args).to.deep.equal([[{ fillColor: 'red', fillOpacity: (3 / 8) * 0.85 + 0.15, dashArray: '1,4,1,4,1,4,100,0' }]]);
    expect(args[0][0]).to.not.equal(styles.common);
    expect(styles.common).to.deep.equal({ fillColor: 'red' });
  });

  it('takes its common style from window.plugin', () => {
    styles.common = { fillColor: 'blue', weight: 2 };
    expect(styleOf({ data: { resCount: 7 } })[0][0]).to.deep.include({ fillColor: 'blue', weight: 2, dashArray: '1,4,100,0' });
  });
});
