import { describe, it, afterEach } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

describe('highlight-portals-my-level', () => {
  const highlighters = highlightersOf(runPlugin('highlight-portals-my-level').setup);
  const playerLevel = window.PLAYER.level;
  afterEach(() => (window.PLAYER.level = playerLevel));

  const highlighted = (name, player, levels) => {
    window.PLAYER.level = player;
    return levels.filter((level) => {
      const portal = fakePortal({ level, data: { level: 0 } });
      highlighters[name]({ portal });
      if (portal.setStyle.called) expect(portal.setStyle.args).to.deep.equal([[{ fillColor: 'red', fillOpacity: 0.6 }]]);
      return portal.setStyle.called;
    });
  };

  it('marks portals at and below the level of the player', () => {
    expect(highlighted('Below My Level', 5, [0, 1, 4, 5, 6, 8])).to.deep.equal([0, 1, 4, 5]);
  });

  it('marks portals at and above the level of the player, clamped to 8', () => {
    expect(highlighted('Above My Level', 5, [0, 4, 5, 6, 8])).to.deep.equal([5, 6, 8]);
    expect(highlighted('Above My Level', 16, [7, 8])).to.deep.equal([8]);
    expect(highlighted('Below My Level', 16, [7, 8])).to.deep.equal([7, 8]);
  });
});
