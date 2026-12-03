import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

/* global L */

describe('highlight-portal-history', () => {
  let create;
  before(() => {
    create = L.Util.create;
    L.Util.create = Object.create;
  });
  after(() => (L.Util.create = create));

  const load = (adjust) => {
    const { setup } = runPlugin('highlight-portal-history');
    const styles = window.plugin.portalHighlighterPortalsHistory.styles;
    if (adjust) adjust(styles);
    const highlighters = highlightersOf(setup);
    const styleOf = (name, history) => {
      const portal = fakePortal({ data: { history } });
      highlighters[name]({ portal });
      return portal.setStyle.args.map(([style]) => style);
    };
    return { styles, styleOf };
  };

  it('derives the styles from their templates, on setup', () => {
    const { styles } = load();
    expect(Object.getPrototypeOf(styles.captured)).to.equal(styles.marked);
    expect(Object.getPrototypeOf(styles.marked)).to.equal(styles.common);
    expect(Object.getPrototypeOf(styles.visited)).to.equal(styles.semiMarked);
    expect(Object.getPrototypeOf(styles.otherVC)).to.equal(styles.commonOther);
    expect(styles.captured.fillColor).to.equal('red');
    expect(styles.visited.fillColor).to.equal('yellow');
    expect(styles.visited.fillOpacity).to.equal(1);
  });

  it('marks visited and captured portals', () => {
    const { styles, styleOf } = load();
    const name = 'History: visited/captured';
    expect(styleOf(name, { visited: true, captured: true })).to.deep.equal([styles.captured]);
    expect(styleOf(name, { visited: true, captured: false })[0]).to.equal(styles.visited);
    expect(styleOf(name, { visited: false, captured: false })).to.deep.equal([]);
    expect(styleOf(name, undefined)).to.deep.equal([]);
  });

  it('marks portals still to visit or capture', () => {
    const { styles, styleOf } = load();
    const name = 'History: not visited/captured';
    expect(styleOf(name, { visited: false, captured: false })[0]).to.equal(styles.visitTarget);
    expect(styleOf(name, { visited: true, captured: false })[0]).to.equal(styles.captureTarget);
    expect(styleOf(name, { visited: true, captured: true })).to.deep.equal([]);
  });

  it('marks portals by scout control', () => {
    const { styles, styleOf } = load();
    expect(styleOf('History: scout controlled', { scoutControlled: true })[0]).to.equal(styles.scoutControlled);
    expect(styleOf('History: scout controlled', { scoutControlled: false })).to.deep.equal([]);
    expect(styleOf('History: not scout controlled', { scoutControlled: false })[0]).to.equal(styles.scoutControllTarget);
    expect(styleOf('History: not scout controlled', { scoutControlled: true })).to.deep.equal([]);
  });

  it('styles the other portals when a style of the user, set on the template, gives them one', () => {
    const { styles, styleOf } = load((s) => (s.commonOther = { fillColor: 'grey' }));
    // the style is inherited only: still not empty
    expect(Object.keys(styles.otherVC)).to.deep.equal([]);
    expect(styleOf('History: visited/captured', { visited: false, captured: false })[0]).to.equal(styles.otherVC);
    expect(styleOf('History: not visited/captured', { visited: true, captured: true })[0]).to.equal(styles.otherNotVC);
    expect(styleOf('History: scout controlled', { scoutControlled: false })[0]).to.equal(styles.otherScout);
    expect(styleOf('History: not scout controlled', { scoutControlled: true })[0]).to.equal(styles.otherNotScout);
  });
});
