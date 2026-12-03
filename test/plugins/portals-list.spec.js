import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { freshPlugin } from './_source.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};

const history = (visited, captured, scoutControlled) => ({ visited, captured, scoutControlled });

// a portal of window.portals, with what the list reads of it
const portal = (guid, team, data, links = { in: [], out: [] }, fields = 0) => ({
  getLatLng: () => ({ lat: 1, lng: 2 }),
  options: { guid, team, data: { history: history(false, false, false), ...data } },
  links,
  fields,
});

describe('portals list', () => {
  let list;
  let replaced;

  before(async () => {
    replaced = {
      portal: IITC.portal,
      toolbox: IITC.toolbox,
      portals: window.portals,
      digits: window.digits,
      dialog: window.dialog,
      useAppPanes: window.useAppPanes,
      addHook: window.addHook,
      // jQuery UI, which other specs load into this process, animates colors with a hook that fails here
      colorHook: $.cssHooks.backgroundColor,
    };
    delete $.cssHooks.backgroundColor;
    window.digits = (n) => `${n}`.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    IITC.toolbox = { addButton: sinon.spy() };
    const setup = await freshPlugin('portals-list');
    list = window.plugin.portalslist;
    setup();
  });

  after(() => {
    Object.assign(IITC, { portal: replaced.portal, toolbox: replaced.toolbox });
    Object.assign(window, {
      portals: replaced.portals,
      digits: replaced.digits,
      dialog: replaced.dialog,
      useAppPanes: replaced.useAppPanes,
      addHook: replaced.addHook,
    });
    document.head.innerHTML = '';
    if (replaced.colorHook) $.cssHooks.backgroundColor = replaced.colorHook;
  });

  beforeEach(() => {
    document.body.innerHTML = '';
    IITC.portal = {
      getLinks: (guid) => window.portals[guid].links,
      getFieldsCount: (guid) => window.portals[guid].fields,
      display: { makePermalink: (ll) => `https://intel.ingress.com/?pll=${ll.lat},${ll.lng}`, renderDetails: sinon.spy() },
      zoomToAndShow: sinon.spy(),
    };
    window.portals = {
      a: portal('a', 1, { title: 'Alpha', level: 3, health: 80, resCount: 8, history: history(true, false, false) }, { in: ['l1'], out: ['l2', 'l3'] }, 2),
      b: portal('b', 2, { title: 'bravo', level: 7, health: 100, resCount: 5, history: history(true, true, true) }),
      c: portal('c', 0, { title: 'Charlie', level: 0, health: 0, resCount: 0 }),
      // a placeholder, made from the end of a link
      d: { getLatLng: () => ({ lat: 1, lng: 2 }), options: { guid: 'd', team: 2, data: {} } },
    };
    window.dialog = sinon.spy();
    window.useAppPanes = () => false;
  });

  afterEach(() => {
    sinon.restore();
  });

  it('sets up the filters and a toolbox button', () => {
    expect(list.FILTERS).to.deep.equal(['All', 'Neutral', 'Resistance', 'Enlightened', '__MACHINA__', 'Visited', 'Captured', 'Scout Controlled']);
    expect(list.FACTION_ABBREVS).to.deep.equal(['Neu', 'Res', 'Enl', 'Mac']);
    expect(IITC.toolbox.addButton.calledOnce).to.be.true;
    expect(IITC.toolbox.addButton.firstCall.args[0]).to.include({ label: 'Portals list', accesskey: 't', action: list.displayPL });
    expect(document.head.querySelector('style')).to.exist;
  });

  it('works out the AP to gain at a portal', () => {
    expect(list.portalApGainMaths(8, 3, 2)).to.deep.equal({
      friendlyAp: 0,
      enemyAp: 8 * 75 + 3 * 187 + 2 * 750 + 500 + 8 * 125 + 250,
      destroyAp: 8 * 75 + 3 * 187 + 2 * 750,
      destroyResoAp: 8 * 75,
      captureAp: 500 + 8 * 125 + 250,
    });
    expect(list.portalApGainMaths(0, 0, 0).friendlyAp).to.equal(8 * 125 + 500 + 250);
    expect(list.portalApGainMaths(5, 0, 0).friendlyAp).to.equal(3 * 125 + 250);
  });

  describe('collecting the portals', () => {
    beforeEach(() => {
      list.counts = Object.fromEntries(list.FILTERS.map((name) => [name, 0]));
    });

    it('counts the portals of each team and history, leaving out placeholders', () => {
      expect(list.getPortals()).to.be.true;

      expect(list.listPortals.map((obj) => obj.portal.options.guid)).to.deep.equal(['a', 'b', 'c']);
      expect(list.counts).to.deep.equal({
        All: 0,
        Neutral: 1,
        Resistance: 1,
        Enlightened: 1,
        __MACHINA__: 0,
        Visited: 2,
        Captured: 1,
        'Scout Controlled': 1,
      });
    });

    it('leaves out portals outside the view', () => {
      const getBounds = sinon.stub(window.map, 'getBounds').returns({ contains: () => false });
      expect(list.getPortals()).to.be.false;
      expect(list.listPortals).to.deep.equal([]);
      getBounds.restore();
    });

    it('fills a row of cells for each portal', () => {
      list.getPortals();
      const row = list.listPortals[0].row;

      expect(row.className).to.equal('res');
      expect([...row.cells].map((cell) => cell.textContent)).to.deep.equal(['', 'Alpha', 'L3', 'Res', '80%', '8', '3', '2', '4 411', '', '']);
      expect([...row.cells].map((cell) => cell.className)).to.deep.equal([
        'alignR',
        'portalTitle',
        '',
        '',
        'alignR',
        'alignR',
        'alignR help',
        'alignR',
        'alignR help',
        'history visited',
        'history unvisited',
      ]);
      expect(row.cells[2].style.backgroundColor).to.equal('rgb(255, 115, 21)');
      expect(row.cells[6].dataset.popover).to.equal('In:\t1\nOut:\t2');
      expect(row.cells[8].dataset.popover).to.equal('Enemy AP:\t4411\n- Destroy AP:\t2661\n- Capture AP:\t1750');
      expect(row.cells[9].innerHTML).to.equal('<div class="icon"></div>');
      expect(list.listPortals[0].values[0]).to.equal('Alpha');
      expect(list.listPortals[0].sortValues[0]).to.equal('alpha');
      expect(list.listPortals[0].sortValues[5]).to.equal(3);
    });

    it('shows the friendly AP for a portal of the own team', () => {
      list.getPortals();
      const cells = list.listPortals[1].row.cells;

      expect(cells[8].dataset.popover).to.equal(
        'Friendly AP:\t625\n- deploy 3 resonator(s)\n- upgrades/mods unknown\nEnemy AP:\t2125\n- Destroy AP:\t375\n- Capture AP:\t1750'
      );
      expect(cells[4].textContent).to.equal('100%');
      expect(list.listPortals[2].row.cells[4].textContent).to.equal('-');
      expect(list.listPortals[2].sortValues[3]).to.equal(-1);
    });

    it('links the portal name to the portal', () => {
      list.getPortals();
      const link = list.listPortals[0].row.cells[1].querySelector('a');

      expect(link.href).to.equal('https://intel.ingress.com/?pll=1,2');
      const click = new document.defaultView.MouseEvent('click', { cancelable: true });
      link.dispatchEvent(click);
      expect(click.defaultPrevented).to.be.true;
      expect(IITC.portal.display.renderDetails.calledOnceWith('a')).to.be.true;

      link.dispatchEvent(new document.defaultView.MouseEvent('dblclick', { cancelable: true }));
      expect(IITC.portal.zoomToAndShow.calledOnceWith('a', [1, 2])).to.be.true;
    });
  });

  describe('the table', () => {
    const shown = () => [...document.querySelectorAll('#portalslist table.portals > tr')].map((row) => row.cells[1].textContent);

    beforeEach(() => {
      list.displayPL();
      // the content of the dialog, put in the page
      // (an element or a jQuery object)
      document.body.append($(window.dialog.firstCall.args[0].html)[0]);
    });

    it('opens in a dialog, sorted by level', () => {
      const options = window.dialog.firstCall.args[0];

      expect(options).to.include({ dialogClass: 'ui-dialog-portalslist', id: 'portal-list', title: 'Portal list: 3 portals', width: 700 });
      expect(list.sortBy).to.equal(1);
      expect(list.sortOrder).to.equal(-1);
      expect(shown()).to.deep.equal(['bravo', 'Alpha', 'Charlie']);
      expect([...document.querySelectorAll('#portalslist table.portals > tr')].map((row) => row.cells[0].textContent)).to.deep.equal(['1', '2', '3']);
    });

    it('is a jQuery object', () => {
      const table = list.portalTable(0, 1, 0, false);
      expect(table.jquery).to.be.a('string');
      expect(table[0].tagName).to.equal('DIV');
    });

    it('heads every column, marking the sorted one', () => {
      const heads = [...document.querySelectorAll('#portalslist thead th')];
      expect(heads.map((th) => th.textContent)).to.deep.equal(['#', ...list.fields.map((field) => field.title)]);
      expect(heads.map((th) => th.className)).to.deep.equal(['', 'sortable', 'sortable sorted', ...Array(list.fields.length - 2).fill('sortable')]);
    });

    it('shows the count of each filter', () => {
      const filters = [...document.querySelectorAll('#portalslist .filters > div')];
      expect(filters.map((div) => div.className)).to.deep.equal(
        list.FILTERS.flatMap((label, i) => {
          const name = `filter${label
            .replaceAll(/[^a-z]/gi, '')
            .substring(0, 3)
            .capitalize()}`;
          return [`name ${name}${i === 0 ? ' active' : ''}`, `count ${name}`];
        })
      );
      expect(filters.map((div) => div.textContent)).to.deep.equal([
        'All:',
        '3',
        'Neutral:',
        '1 (33%)',
        'Resistance:',
        '1 (33%)',
        'Enlightened:',
        '1 (33%)',
        '__MACHINA__:',
        '0 (0%)',
        'Visited:',
        '2 (67%)',
        'Captured:',
        '1 (33%)',
        'Scout Controlled:',
        '1 (33%)',
      ]);
      expect(filters[2].dataset.popover).to.equal('Show only Neutral portals');
      expect(filters[3].dataset.popover).to.equal('Hide Neutral portals ');
      expect(document.querySelector('#portalslist .disclaimer').innerHTML).to.contain(
        '<b>All, Neutral, Resistance, Enlightened, __MACHINA__</b> to only show portals owned by that faction'
      );
    });

    it('sorts by a column clicked, and the other way round on a second click', () => {
      document.querySelectorAll('#portalslist thead th')[1].click();
      expect(shown()).to.deep.equal(['Alpha', 'bravo', 'Charlie']);
      expect(list.sortBy).to.equal(0);
      expect(list.sortOrder).to.equal(1);

      document.querySelectorAll('#portalslist thead th')[1].click();
      expect(shown()).to.deep.equal(['Charlie', 'bravo', 'Alpha']);
      expect(list.sortOrder).to.equal(-1);
      expect(document.querySelectorAll('#portalslist > div')).to.have.lengthOf(1);

      // AP: by enemy AP, highest first
      document.querySelectorAll('#portalslist thead th')[8].click();
      expect(shown()).to.deep.equal(['Alpha', 'bravo', 'Charlie']);
    });

    it('sorts with the comparator of a field', () => {
      list.fields.push({ title: 'Custom', value: (p) => p.options.guid, sort: (a, b) => (a === 'c' ? -1 : b === 'c' ? 1 : 0) });
      try {
        list.getPortals();
        list.portalTable(list.fields.length - 1, 1, 0, false);
        expect(list.listPortals[0].portal.options.guid).to.equal('c');
      } finally {
        list.fields.pop();
      }
    });

    it('shows only the portals of a filter clicked, and all again on a second click', () => {
      const name = (label) => document.querySelector(`#portalslist .filters .name.filter${label}`);
      const count = (label) => document.querySelector(`#portalslist .filters .count.filter${label}`);

      name('Res').click();
      expect(shown()).to.deep.equal(['Alpha']);
      expect(list.filter).to.equal(2);
      expect(name('Res').classList.contains('active')).to.be.true;

      name('Res').click();
      expect(shown()).to.deep.equal(['bravo', 'Alpha', 'Charlie']);
      expect(list.filter).to.equal(0);

      count('Vis').click();
      expect(shown()).to.deep.equal(['Charlie']);
      expect(count('Vis').classList.contains('active')).to.be.true;

      count('Vis').click();
      expect(shown()).to.have.lengthOf(3);

      name('Cap').click();
      expect(shown()).to.deep.equal(['bravo']);
      name('Sco').click();
      expect(shown()).to.deep.equal(['bravo']);
      count('Neu').click();
      expect(shown()).to.deep.equal(['bravo', 'Alpha']);
    });

    it('keeps the filter when sorting', () => {
      document.querySelector('#portalslist .filters .count.filterNeu').click();
      document.querySelectorAll('#portalslist thead th')[1].click();
      expect(shown()).to.deep.equal(['Alpha', 'bravo']);
      expect(document.querySelector('#portalslist .filters .count.filterNeu').classList.contains('active')).to.be.true;
    });
  });

  it('says when there is nothing to show', () => {
    window.portals = {};
    list.displayPL();
    const options = window.dialog.firstCall.args[0];
    expect(options.title).to.equal('Portal list: 0 portals');
    expect($(options.html)[0].outerHTML).to.equal(
      '<div id="portalslist"><table class="noPortals"><tbody><tr><td>Nothing to show!</td></tr></tbody></table></div>'
    );
  });

  it('shows the list in a pane of the app, and takes it away with another pane', () => {
    window.useAppPanes = () => true;

    list.onPaneChanged('plugin-portalslist');
    const pane = document.querySelector('body > #portalslist.mobile');
    expect(pane).to.exist;
    expect(pane.querySelectorAll('table.portals > tr')).to.have.lengthOf(3);
    expect(window.dialog.called).to.be.false;

    list.onPaneChanged('map');
    expect(document.getElementById('portalslist')).to.be.null;
  });

  it('sets up a pane of the app in place of the toolbox button', async () => {
    window.useAppPanes = () => true;
    const addPane = sinon.stub();
    const replacedApp = window.app;
    window.app = { addPane };
    window.addHook = sinon.spy();
    IITC.toolbox = { addButton: sinon.spy() };
    try {
      const setup = await freshPlugin('portals-list');
      setup();
      expect(addPane.calledOnceWith('plugin-portalslist', 'Portals list', 'list')).to.be.true;
      expect(window.addHook.calledOnceWith('paneChanged', window.plugin.portalslist.onPaneChanged)).to.be.true;
      expect(IITC.toolbox.addButton.called).to.be.false;
    } finally {
      window.app = replacedApp;
      window.plugin.portalslist = list;
    }
  });
});
