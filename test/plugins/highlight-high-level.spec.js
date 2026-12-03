import { describe, it } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

describe('highlight-high-level', () => {
  const highlight = highlightersOf(runPlugin('highlight-high-level').setup)['Higher Level Portals'];
  const styles = window.plugin.highlightHighLevel.styles;

  const styleOf = (level) => {
    const portal = fakePortal({ data: { level } });
    highlight({ portal });
    return portal.setStyle.args;
  };

  it('fills L6 orange, L7 red, L8 magenta', () => {
    expect(styleOf(6)).to.deep.equal([[{ fillOpacity: 0.7, fillColor: 'orange' }]]);
    expect(styleOf(7)).to.deep.equal([[{ fillOpacity: 0.7, fillColor: 'red' }]]);
    expect(styleOf(8)).to.deep.equal([[{ fillOpacity: 0.7, fillColor: 'magenta' }]]);
  });

  it('leaves lower levels and portals without a level', () => {
    [0, 1, 5, undefined].forEach((level) => expect(styleOf(level), `L${level}`).to.deep.equal([]));
  });

  it('takes the styles from window.plugin, by level', () => {
    styles.level5 = { fillColor: 'pink' };
    try {
      expect(styleOf(5)).to.deep.equal([[{ fillOpacity: 0.7, fillColor: 'pink' }]]);
    } finally {
      delete styles.level5;
    }
  });
});
