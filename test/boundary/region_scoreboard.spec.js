import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, process */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the region scores (window.RegionScoreboardSetup): the toolbox button or app pane it adds, the
 * dialog it opens through window.dialog, the request it makes through window.postAjax, and the elements of the
 * dialog, by id and class, that plugins and styles reach.
 * Baseline: upstream (see ./deviations.js).
 */

let utils;
let setup;

before(async () => {
  await import('../../core/code/utils.js');
  // kept here: other specs replace IITC.utils
  utils = IITC.utils;
  await import('../../core/code/region_scoreboard.js');
  setup = window.RegionScoreboardSetup;
});

const HOUR = 60 * 60 * 1000;
const CP = 5 * HOUR;
const CYCLE = 35 * CP;
// a cycle starting 2026-12-01 13:00 UTC; 2859 is the next cycle in which Machina pauses
const CYCLE_START = 2851 * CYCLE;
// 30 minutes into checkpoint 11
const NOW = CYCLE_START + 10 * CP + HOUR / 2;

const result = () => ({
  regionName: 'NR02-GOLF-12',
  gameScore: ['3000', '1000'],
  topAgents: [
    { nick: 'enlAgent', team: 'ENLIGHTENED' },
    { nick: 'resAgent', team: 'RESISTANCE' },
  ],
  // checkpoint 3 is missing
  scoreHistory: [
    ['1', '100', '200'],
    ['2', '300', '100'],
    ['4', '500', '400'],
    ['5', '600', '450'],
    ['10', '2000', '50'],
  ],
});

// a number as window.digits groups its thousands
const n = (text) => text.replace(/ (?=\d{3})/g, window.digits(1000).slice(1, -3));

// a touch event as jQuery and the DOM both read it
const touch = (type, clientX, clientY) => {
  const event = new document.defaultView.Event(type, { bubbles: true });
  const list = [{ clientX, clientY }];
  Object.defineProperty(event, 'touches', { value: list });
  Object.defineProperty(event, 'changedTouches', { value: list });
  return event;
};

describe('boundary: region scores', () => {
  let saved;
  let clock;
  let dialogs;
  let hooks;

  const dialog = () => dialogs[dialogs.length - 1].box[0];
  const $$ = (selector) => [...dialog().querySelectorAll(selector)];
  const one = (selector) => dialog().querySelector(selector);
  const request = (n = -1) => window.postAjax.getCall(n);
  const respond = (data = { result: result() }, n = -1) => request(n).args[2](data);
  const openDesktop = () => {
    setup();
    IITC.toolbox.addButton.lastCall.args[0].action();
  };

  before(() => {
    saved = { TZ: process.env.TZ };
    process.env.TZ = 'UTC';
  });
  after(() => {
    if (saved.TZ === undefined) delete process.env.TZ;
    else process.env.TZ = saved.TZ;
  });

  beforeEach(() => {
    saved.window = Object.fromEntries(
      ['dialog', 'postAjax', 'useAppPanes', 'app', 'addHook', 'plugin', 'setInterval', 'clearInterval', 'PLAYER'].map((key) => [key, window[key]])
    );
    saved.IITC = { utils: IITC.utils, toolbox: IITC.toolbox, popover: IITC.popover };
    saved.getCenter = window.map.getCenter;

    clock = sinon.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
    window.setInterval = (fn, ms) => setInterval(fn, ms);
    window.clearInterval = (id) => clearInterval(id);

    // hours and minutes in UTC, as Date gives them with TZ=UTC
    IITC.utils = { ...utils, unixTimeToHHmm: (time) => new Date(time).toISOString().slice(11, 16) };
    IITC.toolbox = { addButton: sinon.spy() };
    IITC.popover = { bind: sinon.spy() };
    dialogs = [];
    window.dialog = sinon.spy((options) => {
      const box = $('<div>').html(options.html).appendTo(document.body);
      dialogs.push({ options, box });
      return box;
    });
    window.postAjax = sinon.spy();
    window.useAppPanes = () => false;
    window.PLAYER = { level: 8, nickname: 'me', team: 'ENLIGHTENED' };
    hooks = [];
    window.addHook = (event, fn) => hooks.push({ event, fn });
    window.app = { addPane: sinon.spy() };
    window.map.getCenter = () => ({ lat: 35.1234567, lng: 139.7654321 });
    delete window.plugin;
  });

  afterEach(() => {
    // closes the dialog, as jQuery UI calls closeCallback, so that the next test starts without one
    for (const { options, box } of dialogs) {
      if (box[0].isConnected) {
        options.closeCallback();
        box.remove();
      }
    }
    for (const { event, fn } of hooks) if (event === 'paneChanged') fn('map');
    clock.restore();
    sinon.restore();
    for (const [key, value] of Object.entries(saved.window)) {
      if (value === undefined) delete window[key];
      else window[key] = value;
    }
    Object.assign(IITC, saved.IITC);
    window.map.getCenter = saved.getCenter;
  });

  it('RegionScoreboardSetup is a plain function without parameters', () => {
    expect(setup).to.be.a('function');
    expect(setup.length).to.equal(0);
    expect(setup.prototype).to.be.an('object');
  });

  describe('setup', () => {
    it('adds a toolbox button that opens the dialog', () => {
      expect(setup()).to.be.undefined;
      expect(IITC.toolbox.addButton.calledOnce).to.be.true;
      const { action, ...button } = IITC.toolbox.addButton.firstCall.args[0];
      expect(button).to.deep.equal({ id: 'scoreboard', label: 'Region scores', title: 'View regional scoreboard' });
      expect(action).to.be.a('function');
      expect(window.app.addPane.called).to.be.false;
    });

    it('adds an app pane instead, in the app, shown while the pane is', () => {
      window.useAppPanes = () => true;
      setup();
      expect(IITC.toolbox.addButton.called).to.be.false;
      expect(window.app.addPane.calledOnceWithExactly('regionScoreboard', 'Region scores', 'leaderboard')).to.be.true;
      expect(hooks.map(({ event }) => event)).to.deep.equal(['paneChanged']);

      hooks[0].fn('regionScoreboard');
      expect(window.dialog.called).to.be.false;
      const panes = document.body.querySelectorAll(':scope > .region-scoreboard-dialog');
      expect(panes.length).to.equal(1);
      const [pane] = panes;
      expect(pane.tagName).to.equal('DIV');
      expect(pane.className).to.equal('safe-area-insets region-scoreboard-dialog');
      expect(pane.getAttribute('style')).to.equal('position: absolute; top: 0; bottom: 0; width: 100%; max-width: 412px');
      expect(pane.innerHTML).to.equal('Loading regional scores...');
      expect(request().args[0]).to.equal('getRegionScoreDetails');

      request().args[2]({ result: result() });
      expect(pane.querySelector('.cellscore')).to.not.be.null;
      expect(clock.countTimers()).to.equal(1);

      hooks[0].fn('map');
      expect(pane.isConnected).to.be.false;
      expect(clock.countTimers()).to.equal(0);
      // and again, a new one
      hooks[0].fn('regionScoreboard');
      expect(document.body.querySelector(':scope > .region-scoreboard-dialog')).to.not.equal(pane);
    });
  });

  describe('dialog', () => {
    it('opens through window.dialog, and asks for the scores of the map center', () => {
      openDesktop();
      expect(window.dialog.calledOnce).to.be.true;
      const { closeCallback, ...options } = window.dialog.firstCall.args[0];
      expect(options).to.deep.equal({ title: 'Region scores', html: 'Loading regional scores...', width: 520, height: 600 });
      expect(closeCallback).to.be.a('function');
      expect(dialog().classList.contains('region-scoreboard-dialog')).to.be.true;
      expect(dialog().innerHTML).to.equal('Loading regional scores...');

      expect(window.postAjax.calledOnce).to.be.true;
      const [action, data, success, failure] = request().args;
      expect(action).to.equal('getRegionScoreDetails');
      expect(data).to.deep.equal({ latE6: 35123457, lngE6: 139765432 });
      expect(success).to.be.a('function');
      expect(failure).to.be.a('function');
    });

    it('reuses the open dialog', () => {
      openDesktop();
      IITC.toolbox.addButton.lastCall.args[0].action();
      expect(window.dialog.calledOnce).to.be.true;
      expect(window.postAjax.calledTwice).to.be.true;
    });

    it('tells of a failed request, and of an answer without result', () => {
      openDesktop();
      request().args[3]();
      expect(dialog().innerHTML).to.equal('Failed to load region scores - try again');
      IITC.toolbox.addButton.lastCall.args[0].action();
      expect(dialog().innerHTML).to.equal('Loading regional scores...');
      respond({ error: 'x' });
      expect(dialog().innerHTML).to.equal('Failed to load region scores - try again');
    });

    it('ignores the answer to a request made before the last one, or for a closed dialog', () => {
      openDesktop();
      IITC.toolbox.addButton.lastCall.args[0].action();
      respond(undefined, 0);
      request(0).args[3]();
      expect(dialog().innerHTML).to.equal('Loading regional scores...');

      dialogs[0].options.closeCallback();
      respond();
      expect(dialog().innerHTML).to.equal('Loading regional scores...');
      expect(clock.countTimers()).to.equal(0);
    });

    it('shows the scores, in their sections', () => {
      openDesktop();
      respond();
      const root = dialog().firstElementChild;
      expect(dialog().children.length).to.equal(2);
      expect(root.className).to.equal('cellscore');
      expect(dialog().lastElementChild.className).to.equal('checkpoint_timers');

      const sections = [...root.children];
      expect(sections.map((section) => [section.tagName, section.className, section.open])).to.deep.equal([
        ['DETAILS', 'scoreboard-section region-selection', false],
        ['DETAILS', 'scoreboard-section', true],
        ['DETAILS', 'scoreboard-section checkpoint-section', true],
        ['DETAILS', 'scoreboard-section', true],
      ]);
      expect(sections.map((section) => section.querySelector('summary').textContent)).to.deep.equal([
        'Region selectionNR02-GOLF-12',
        'Current scores',
        'Checkpoints',
        'Top agents',
      ]);
      expect(one('.region-summary-name').textContent).to.equal('NR02-GOLF-12');
    });

    it('has the region form', () => {
      openDesktop();
      respond();
      const form = one('form.region-select-form');
      const input = form.querySelector('input[name="region"]');
      expect(input.outerHTML).to.equal('<input name="region" type="text" required="" placeholder="NR02-GOLF-12" value="">');
      expect([...form.querySelectorAll('button')].map((b) => b.outerHTML)).to.deep.equal([
        '<button type="submit">Show region</button>',
        '<button class="map-center" type="button">Use map center</button>',
      ]);
      expect(one('p.region-error').outerHTML).to.equal('<p class="region-error" role="alert" aria-live="polite"></p>');
    });

    it('names the region with the regions plugin, when there is one', () => {
      window.plugin = { regions: { getNameFromLatLng: sinon.stub().returns('AM01-ALPHA-01') } };
      openDesktop();
      respond();
      expect(window.plugin.regions.getNameFromLatLng.calledOnceWithExactly({ lat: 35.123457, lng: 139.765432 })).to.be.true;
      expect(one('input[name="region"]').value).to.equal('AM01-ALPHA-01');
    });

    it('shows the current scores, own faction first, with a chart', () => {
      openDesktop();
      respond();
      const overview = one('.historychart > table#overview');
      expect([...overview.rows].map((row) => [...row.cells].map((cell) => [cell.className, cell.textContent]))).to.deep.equal([
        [
          ['enl', 'Enlightened'],
          ['enl', n('3 000')],
          ['', ' '],
          ['enl', '( 528 )'],
        ],
        [
          ['res', 'Resistance'],
          ['res', n('1 000')],
          ['', ' '],
          ['res', '( 205 )'],
        ],
      ]);
      expect(overview.rows[0].cells[2].innerHTML).to.equal(
        '<div style="background:#03DC03; width: 100%; height: 1.3ex; border: 2px outset #03DC03; margin-top: 2px"> </div>'
      );
      expect(overview.rows[1].cells[2].firstElementChild.style.width).to.equal('33%');

      const chart = one('.historychart > .history-chart-container');
      const svg = chart.querySelector('svg.history-chart');
      expect(['width', 'height', 'viewBox'].map((name) => svg.getAttribute(name))).to.deep.equal(['400', '133', '0 0 400 133']);
      expect(chart.querySelector('label').outerHTML).to.equal('<label><input type="checkbox" class="logscale"> log</label>');
      expect(svg.querySelectorAll('g.checkpoint').length).to.equal(35);
      expect(svg.querySelectorAll('g.checkpoint circle').length).to.equal(10);
      expect(svg.querySelectorAll(':scope > polyline').length).to.equal(4);
      expect(svg.querySelector('g.checkpoint[data-cp="4"]').innerHTML).to.equal(
        '<rect x="75" y="10" width="10" height="100" fill="black" fill-opacity="0"></rect>' +
          '<circle cx="80" cy="87" r="3" stroke-width="1" stroke="#03DC03" fill="#03DC03" fill-opacity="0.5"></circle>' +
          '<circle cx="80" cy="92" r="3" stroke-width="1" stroke="#0088FF" fill="#0088FF" fill-opacity="0.5"></circle>'
      );
      expect([...svg.querySelectorAll('text')].map((text) => text.textContent)).to.deep.equal(['5', '10', '15', '20', '25', '30', '35', '1k', '2k']);
    });

    it('shows Resistance first to a Resistance agent', () => {
      window.PLAYER = { level: 8, nickname: 'me', team: 'RESISTANCE' };
      openDesktop();
      respond();
      expect([...one('#overview').rows].map((row) => row.cells[0].textContent)).to.deep.equal(['Resistance', 'Enlightened']);
      expect([...one('.checkpoint_table thead tr').cells].map((cell) => cell.textContent)).to.deep.equal(['CP', 'Time', 'Resistance', 'Enlightened']);
    });

    it('binds the popovers of the overview and of each checkpoint', () => {
      openDesktop();
      respond();
      const binds = IITC.popover.bind.args;
      expect(binds.length).to.equal(36);
      const checkpoints = $$('g.checkpoint');
      expect(binds.slice(0, 35).map(([elem]) => elem)).to.deep.equal(checkpoints);
      expect(binds[35][0]).to.equal(one('#overview'));
      expect(Object.keys(binds[35][1])).to.deep.equal(['html']);
      expect(binds[35][1].html).to.equal(
        utils.textToTable(
          n(
            'Current:\nEnlightened\t3 000\t75%\nResistance\t1 000\t25%\n' +
              '<hr>Estimated:\nEnlightened\t528\t72.03%\nResistance\t205\t27.97%\n' +
              '<hr>\nResistance requires:\t11 306 \nCheckpoint(s) left:\t25 \n'
          )
        )
      );
      expect(binds[3][1]).to.deep.equal({
        html: utils.textToTable('CP:\t4\t-\t02.12 09:00\n<hr>\nEnl:\t500\nRes:\t400'),
        className: 'checkpointtooltip',
      });
      expect(binds[1][1].html).to.equal(utils.textToTable('CP:\t2\t-\t01.12 23:00\n<hr>\nEnl:\t300\t(+200)\nRes:\t100\t(-100)'));
      expect(binds[20][1]).to.deep.equal({ html: utils.textToTable('CP:\t21\t-\t05.12 22:00\n<hr>'), className: 'checkpointtooltip' });
    });

    it('lists the checkpoints of the cycle, with the scores of the current one', () => {
      openDesktop();
      respond();
      expect(one('input.checkpoint-date').outerHTML).to.equal('<input type="date" class="checkpoint-date" value="2026-12-01">');
      expect($$('.checkpoint-cycle-controls > *').map((elem) => elem.className)).to.deep.equal([
        'checkpoint-cycle-previous',
        'checkpoint-date',
        'checkpoint-cycle-next',
        'checkpoint-cycle-current',
      ]);
      const history = one('.checkpoint-history');
      expect(history.querySelector('.mac_pause')).to.be.null;
      const table = history.querySelector('table.checkpoint_table');
      const rows = (selector) =>
        [...table.querySelectorAll(selector)].map((row) => [row.className, ...[...row.cells].map((cell) => cell.className + ':' + cell.textContent)]);
      expect(rows('thead tr')).to.deep.equal([
        ['', ':CP', ':Time', ':Enlightened', ':Resistance'],
        ['cp_total', ':', ':', n('enl:3 500'), n('res:1 200')],
      ]);
      const body = rows('tbody tr');
      expect(body.length).to.equal(35);
      expect(body[0]).to.deep.equal(['', ':35', ':08.12 20:00', ':–', ':–']);
      expect(body[25]).to.deep.equal(['', ':10', ':15:00', n('enl:2 000'), ':50']);
      expect(body[30]).to.deep.equal(['', ':5', ':14:00', 'enl:600', ':450']);
      expect(body[31]).to.deep.equal(['', ':4', ':09:00', 'enl:500', ':400']);
      expect(body[32]).to.deep.equal(['daychange', ':3', ':02.12 04:00', ':–', ':–']);
      expect(body[33]).to.deep.equal(['', ':2', ':23:00', 'enl:300', ':100']);
      expect(body[34]).to.deep.equal(['', ':1', ':01.12 18:00', ':100', 'res:200']);
    });

    it('lists the top agents', () => {
      openDesktop();
      respond();
      const table = $$('.scoreboard-section')[3].querySelector('table');
      expect(table.outerHTML).to.equal(
        '<table><tbody><tr><th>#</th><th>Agent</th></tr>' +
          '<tr><td>1</td><td class="nickname enl">enlAgent</td></tr>' +
          '<tr><td>2</td><td class="nickname res">resAgent</td></tr></tbody></table>'
      );
      openDesktop();
      respond({ result: { ...result(), topAgents: [] } });
      expect($$('.scoreboard-section')[3].querySelector('table tr:last-child').innerHTML).to.equal('<td colspan="2"><i>no top agents</i></td>');
    });

    it('counts down to the next checkpoint, until closed', () => {
      openDesktop();
      respond();
      expect(one('.checkpoint_timers').outerHTML).to.equal(
        '<div class="checkpoint_timers"><div class="checkpoint-timer-row">' +
          '<span>Next CP at: 20:00 (in <span id="cycletimer">4:30:00</span>)</span>' +
          '<span>Cycle ends: 08.12 20:00</span></div></div>'
      );
      clock.tick(1000);
      expect(one('#cycletimer').innerHTML).to.equal('4:29:59');
      clock.setSystemTime(NOW + 4.5 * HOUR);
      clock.tick(1000);
      expect(one('#cycletimer').innerHTML).to.equal('0:00:00');
      dialogs[0].options.closeCallback();
      expect(clock.countTimers()).to.equal(0);
    });

    it('moves between cycles, with the buttons, the date and a swipe', () => {
      openDesktop();
      respond();
      const date = () => one('input.checkpoint-date').value;
      const scoreColumns = () => one('.checkpoint_table thead tr').cells.length;

      one('.checkpoint-cycle-previous').click();
      expect(date()).to.equal('2026-11-24');
      expect(scoreColumns()).to.equal(2);
      expect(one('.checkpoint_table tbody tr').textContent).to.equal('3501.12 13:00');
      expect(one('.checkpoint_table .cp_total')).to.be.null;

      one('.checkpoint-cycle-current').click();
      expect(date()).to.equal('2026-12-01');
      expect(scoreColumns()).to.equal(4);

      one('.checkpoint-cycle-next').click();
      expect(date()).to.equal('2026-12-08');
      expect(scoreColumns()).to.equal(2);

      // the cycle starting on that day, or else the one going on at its start
      const input = one('input.checkpoint-date');
      input.value = '2027-01-28';
      input.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
      expect(date()).to.equal('2027-01-28');
      expect(one('.checkpoint-history > .mac_pause').outerHTML).to.equal('<div class="mac_pause">MAC paused</div>');
      input.value = '2026-12-03';
      input.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
      expect(date()).to.equal('2026-12-01');
      expect(scoreColumns()).to.equal(4);
      input.value = '';
      input.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
      expect(date()).to.equal('');

      const history = one('.checkpoint-history');
      // to the left: the next cycle
      history.dispatchEvent(touch('touchstart', 200, 100));
      history.dispatchEvent(touch('touchend', 100, 120));
      expect(date()).to.equal('2026-12-08');
      // to the right: the previous one
      history.dispatchEvent(touch('touchstart', 100, 100));
      history.dispatchEvent(touch('touchend', 200, 100));
      expect(date()).to.equal('2026-12-01');
      // too short, or more up than across
      history.dispatchEvent(touch('touchstart', 100, 100));
      history.dispatchEvent(touch('touchend', 140, 100));
      history.dispatchEvent(touch('touchstart', 100, 100));
      history.dispatchEvent(touch('touchend', 200, 300));
      expect(date()).to.equal('2026-12-01');
      // a cancelled touch, or an end without a start
      history.dispatchEvent(touch('touchstart', 100, 100));
      history.dispatchEvent(touch('touchcancel', 100, 100));
      history.dispatchEvent(touch('touchend', 300, 100));
      expect(date()).to.equal('2026-12-01');
    });

    it('draws the chart on a log scale, and binds the checkpoint popovers again', () => {
      openDesktop();
      respond();
      const svg = one('svg.history-chart');
      const linear = svg.innerHTML;
      const logscale = one('input.logscale');
      logscale.checked = true;
      logscale.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
      expect(svg.innerHTML).to.not.equal(linear);
      expect([...svg.querySelectorAll('text')].slice(7).map((text) => text.textContent)).to.deep.equal(['1k', '100', '10', '1']);
      expect(IITC.popover.bind.callCount).to.equal(36 + 35);
      logscale.checked = false;
      logscale.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
      expect(svg.innerHTML).to.equal(linear);
    });

    it('keeps the open sections and the scale when it loads another region', () => {
      openDesktop();
      respond();
      const sections = $$('details.scoreboard-section');
      sections[0].open = true;
      sections[1].open = false;
      one('input.logscale').checked = true;

      one('button.map-center').click();
      expect(window.postAjax.calledTwice).to.be.true;
      expect(dialog().innerHTML).to.equal('Loading regional scores...');
      respond();
      expect($$('details.scoreboard-section').map((section) => section.open)).to.deep.equal([true, false, true, true]);
      expect(one('input.logscale').checked).to.be.true;
      expect(one('input.logscale').getAttribute('checked')).to.equal('');
      // and after a failed load too
      one('button.map-center').click();
      request().args[3]();
      IITC.toolbox.addButton.lastCall.args[0].action();
      respond();
      expect($$('details.scoreboard-section').map((section) => section.open)).to.deep.equal([true, false, true, true]);
    });

    it('starts over in a new dialog', () => {
      openDesktop();
      respond();
      $$('details.scoreboard-section')[1].open = false;
      dialogs[0].options.closeCallback();
      dialogs[0].box.remove();
      openDesktop();
      respond();
      expect(window.dialog.calledTwice).to.be.true;
      expect($$('details.scoreboard-section').map((section) => section.open)).to.deep.equal([false, true, true, true]);
    });

    describe('region form', () => {
      const submit = (value) => {
        one('input[name="region"]').value = value;
        const event = new document.defaultView.Event('submit', { bubbles: true, cancelable: true });
        one('form.region-select-form').dispatchEvent(event);
        return event;
      };

      it('needs the regions plugin', () => {
        openDesktop();
        respond();
        const event = submit('NR02-GOLF-12');
        expect(event.defaultPrevented).to.be.true;
        expect(one('.region-error').textContent).to.equal('Enable the Ingress scoring regions plugin to select a region ID.');
        expect(window.postAjax.calledOnce).to.be.true;
      });

      it('asks for a valid region', () => {
        window.plugin = { regions: { getNameFromLatLng: () => 'X', getCellFromName: sinon.stub().returns(null) } };
        openDesktop();
        respond();
        submit('nonsense');
        expect(window.plugin.regions.getCellFromName.calledOnceWithExactly('nonsense')).to.be.true;
        expect(one('.region-error').textContent).to.equal('Enter a valid region ID, for example NR02-GOLF-12.');
        expect(window.postAjax.calledOnce).to.be.true;
      });

      it('loads the region at the center of its cell', () => {
        const cell = { getLatLng: () => ({ lat: 1.23456789, lng: -2.3456789 }) };
        window.plugin = { regions: { getNameFromLatLng: () => 'X', getCellFromName: sinon.stub().returns(cell) } };
        openDesktop();
        respond();
        submit('AM01-ALPHA-01');
        expect(window.postAjax.calledTwice).to.be.true;
        expect(request().args[1]).to.deep.equal({ latE6: 1234568, lngE6: -2345679 });
        expect(dialog().innerHTML).to.equal('Loading regional scores...');
      });
    });
  });
});
