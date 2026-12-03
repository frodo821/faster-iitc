import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/portal-counts.js');

const portalcounts = window.plugin.portalcounts;

const portal = (level, team, inView = true) => ({ options: { level, team }, getLatLng: () => ({ inView }) });

describe('portal-counts', () => {
  let dialog;
  let savedMap;

  beforeEach(() => {
    window.MAX_PORTAL_LEVEL = 8;
    window.portals = {
      a: portal(8, window.TEAM_ENL),
      b: portal(8, window.TEAM_ENL),
      c: portal(3, window.TEAM_RES),
      d: portal(1, window.TEAM_MAC),
      e: portal(0, window.TEAM_NONE),
      f: portal(0, window.TEAM_RES),
      g: portal(5, window.TEAM_RES, false),
    };
    sinon.stub(window.map, 'getBounds').returns({ contains: (latlng) => latlng.inView });
    savedMap = IITC.map;
    IITC.map = { tiles: { getDataZoomParameters: () => ({ hasPortals: true }) } };
    dialog = sinon.stub(window, 'dialog').callsFake((options) => {
      const box = document.createElement('div');
      box.innerHTML = options.html;
      document.body.append(box);
    });
    portalcounts.nozeroes = true;
  });

  afterEach(() => {
    sinon.restore();
    document.body.innerHTML = '';
    delete window.portals;
    IITC.map = savedMap;
  });

  it('formats by replacing each %s in turn', () => {
    expect(portalcounts.format('M %s,%s L %s', 1, 2.5, 'x')).to.equal('M 1,2.5 L x');
    expect(portalcounts.format('%s %s', 1)).to.equal('1 %s');
  });

  it('counts the portals in view by level and team', () => {
    portalcounts.getPortals();

    expect(portalcounts.portalDataByLevel[8]).to.deep.equal({ count: 2, teamCount: [0, 0, 2, 0] });
    expect(portalcounts.portalDataByLevel[3]).to.deep.equal({ count: 1, teamCount: [0, 1, 0, 0] });
    expect(portalcounts.portalDataByLevel[0]).to.deep.equal({ count: 2, teamCount: [1, 1, 0, 0] });
    expect(portalcounts.portalDataByLevel[5]).to.deep.equal({ count: 0, teamCount: [0, 0, 0, 0] });
    expect(portalcounts.portalDataByTeam.map((t) => t.count)).to.deep.equal([1, 2, 2, 1]);
    expect(portalcounts.portalDataByTeam[window.TEAM_RES].levelCount).to.deep.equal([1, 0, 0, 1, 0, 0, 0, 0, 0]);
  });

  it('shows the table and the chart in a dialog, without the empty levels', () => {
    portalcounts.getPortals();

    expect(dialog.calledOnce).to.be.true;
    const options = dialog.firstCall.args[0];
    expect(options.title).to.equal('Portal counts: 6 portals');
    expect(options.id).to.equal('plugin-portal-counts');

    const counts = document.getElementById('portalcounts');
    expect(counts.classList.contains('nozeroes')).to.be.true;
    const rows = [...counts.querySelectorAll('table tr')].map((tr) => [...tr.children].map((cell) => cell.textContent));
    expect(rows[0]).to.deep.equal(['', 'Resistance', 'Enlightened', '__MACHINA__']);
    expect(rows[1]).to.deep.equal(['Level 8', '0', '2', '0']);
    expect(rows.at(-2)).to.deep.equal(['Total:', '2', '2', '1']);
    expect(rows.at(-1)).to.deep.equal(['Neutral:', '1']);
    expect(counts.querySelectorAll('tr.zeroes')).to.have.length(5);

    const svg = counts.querySelector('svg');
    expect(svg.getAttribute('width')).to.equal('350');
    expect(svg.querySelectorAll('g')).to.have.length(5);
    expect([...svg.querySelectorAll('text')].map((t) => t.textContent)).to.deep.equal(['All', 'Res', 'Enl', 'Mac', '17%', '33%', '33%', '17%']);

    svg.dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
    expect(counts.classList.contains('nozeroes')).to.be.false;
  });

  it('warns when the map has no portals at this zoom, and says when there are none', () => {
    IITC.map.tiles.getDataZoomParameters = () => ({ hasPortals: false });
    window.portals = {};
    portalcounts.nozeroes = false;
    portalcounts.getPortals();

    const counts = document.getElementById('portalcounts');
    expect(counts.textContent).to.equal('No Portals in range!Warning: Portal counts is inaccurate when zoomed to link-level');
    expect(counts.classList.contains('nozeroes')).to.be.false;
    expect(dialog.firstCall.args[0].title).to.equal('Portal counts: 0 portals');
  });

  it('shows the counts in the pane of the app, and takes them away when the pane changes', () => {
    sinon.stub(window, 'useAppPanes').returns(true);
    portalcounts.onPaneChanged('plugin-portalcounts');

    expect(dialog.called).to.be.false;
    const counts = document.getElementById('portalcounts');
    expect(counts.parentElement).to.equal(document.body);
    expect(counts.className).to.equal('mobile nozeroes');
    expect(counts.querySelector('.ui-dialog-title').textContent).to.equal('6 portals');

    portalcounts.onPaneChanged('map');
    expect(document.getElementById('portalcounts')).to.be.null;
  });

  describe('chart parts', () => {
    it('makes a bar of the levels, the highest on top', () => {
      const bar = portalcounts.makeBar([0, 1, 0, 3], 'Enlightened', '#03DC03', 30);

      expect(bar.attr('transform')).to.equal('translate(30,0)');
      const rects = bar.children('rect');
      expect(rects.map((i, r) => [[r.getAttribute('y'), r.getAttribute('height'), r.getAttribute('title')]]).get()).to.deep.equal([
        ['20', '135', 'L3'],
        ['155', '45', 'L1'],
      ]);
      const text = bar.children('text');
      expect(text.text()).to.equal('Enl');
      expect(text.attr('title')).to.equal('Enlightened');
      expect(text.attr('fill')).to.equal('#03DC03');
    });

    it('makes a pie slice with its label, or nothing for an empty one', () => {
      const slice = portalcounts.makePie(0, 0.25, '#0088FF', 'Resistance');

      expect(slice).to.have.length(2);
      expect(slice.eq(0).attr('d')).to.equal('M 8.572527594031473e-15,-70 A 70,70 0 0 1 70,4.2862637970157365e-15 L 0,0 z');
      expect(slice.eq(1).text()).to.equal('25%');
      expect(portalcounts.makePie(0.5, 0.5, '#0088FF', 'Resistance')).to.have.length(0);
    });

    it('makes a ring segment of a level', () => {
      const ring = portalcounts.makeRing(0, 0.5, 3);

      expect(ring.attr('fill')).to.equal(window.COLORS_LVL[3]);
      expect(ring.attr('title')).to.equal('L3');
      expect(ring.attr('d')).to.match(/^M 1\.2\d*e-14,-100 A 100,100 0 0 1 0,100 L 0,70 A 70,70 0 0 0 8\.5\d*e-15,-70 Z$/);
    });

    it('closes a full ring and a full pie', () => {
      expect(portalcounts.makeRing(0, 1, 1).attr('d')).to.contain('A 100,100 0 1 1 -0.00001');
      expect(portalcounts.makePie(0, 1, '#fff', 'x').eq(0).attr('d')).to.contain('A 70,70 0 1 1 -0.00001');
    });
  });
});
