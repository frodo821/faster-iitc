import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the sidebar: window.setupSidebar and window.setupPlayerStat, the player stats they render and the
 * fields they add to window.PLAYER, the sidebar updates on the portalAdded and portalDetailLoaded hooks, the
 * permalink button, and the portal image a click on the preview opens. Baseline: upstream (see ./deviations.js).
 */

let setupSidebar;
let setupPlayerStat;

before(async () => {
  await import('../../core/code/utils.js');
  await import('../../core/code/popover.js');
  await import('../../core/code/sidebar.js');
  // other suites replace these with stubs
  setupSidebar = window.setupSidebar;
  setupPlayerStat = window.setupPlayerStat;
});

const PLAYER = () => ({
  nickname: 'agent',
  team: 'RESISTANCE',
  verified_level: 12,
  ap: '1500000',
  min_ap_for_current_level: '1000000',
  min_ap_for_next_level: '2000000',
  energy: 6000,
  xm_capacity: '12000',
  available_invites: 2,
});

describe('boundary: sidebar', () => {
  let saved;
  let hooks;
  let stubL;

  beforeEach(() => {
    saved = { window: { ...window }, IITC: { ...IITC } };
    stubL = globalThis.L;
    // a smartphone: the sidebar toggle, a Leaflet control, is not added
    IITC.utils = { ...IITC.utils, isSmartphone: () => true };
    hooks = {};
    Object.assign(window, {
      setupSidebar,
      setupPlayerStat,
      PLAYER: PLAYER(),
      setupStyles: sinon.spy(),
      addHook: (event, callback) => (hooks[event] ||= []).push(callback),
      artifact: { setup: sinon.spy() },
      RegionScoreboardSetup: sinon.spy(),
      dialog: sinon.spy(),
      selectedPortal: 'selected',
    });
    IITC.toolbox = { addButton: sinon.spy() };
    IITC.portal = {
      ...IITC.portal,
      display: { renderDetails: sinon.spy(), renderToSidebar: sinon.spy(), makePermalink: sinon.stub().returns('https://link'), resetScroll() {} },
    };
    document.body.className = '';
    document.body.innerHTML =
      '<div id="scrollwrapper"><div id="sidebar" style="display: none"><div id="playerstat">t</div><div id="portaldetails"></div></div></div>';
  });

  afterEach(() => {
    sinon.restore();
    for (const key of Object.keys(window)) if (!(key in saved.window)) delete window[key];
    Object.assign(window, saved.window);
    Object.assign(IITC, saved.IITC);
    globalThis.L = stubL;
    document.body.innerHTML = '';
  });

  describe('setupPlayerStat', () => {
    it('adds level and nickMatcher to window.PLAYER', () => {
      window.setupPlayerStat();
      expect(window.PLAYER.level).to.equal(12);
      expect('hi agent!'.match(window.PLAYER.nickMatcher)).to.deep.equal(['agent']);
      expect(window.PLAYER.nickMatcher.flags).to.equal('gi');
    });

    it('renders the level, name, sign out link, XM and level progress into #playerstat', () => {
      window.setupPlayerStat();
      const h2 = document.querySelector('#playerstat > h2');
      expect(h2.firstChild.textContent.trim()).to.equal('12');
      expect(h2.querySelector('#name .playername.res').textContent).to.equal('agent');
      expect(h2.querySelector('#signout').getAttribute('href')).to.equal('https://intel.ingress.com/logout');
      expect(h2.querySelector('#stats sup').textContent).to.equal('XM: 50%');
      expect(h2.querySelector('#stats sub').textContent).to.equal('level: 50%');
      const popover = h2.dataset.popover;
      expect(popover).to.contain('Level:\t12\n');
      expect(popover).to.contain('XM:\t6000 / 12000\n');
      expect(popover).to.match(/level up in:\t500\D?000 AP/);
      expect(popover).to.contain('Invites:\t2');
    });

    it('tells the maximum level, without a level to reach', () => {
      window.PLAYER = { ...PLAYER(), team: 'ENLIGHTENED', min_ap_for_next_level: '0' };
      window.setupPlayerStat();
      expect(document.querySelector('#playerstat .playername.enl')).to.not.be.null;
      expect(document.querySelector('#stats sub').textContent).to.equal('max level');
      expect(document.querySelector('#playerstat > h2').dataset.popover).to.contain('Maximum level reached(!)');
    });
  });

  describe('setupSidebar', () => {
    it('sets up the styles and the player stats through window, so plugins can replace them, and shows the sidebar', () => {
      window.setupPlayerStat = sinon.spy();
      window.setupSidebar();
      expect(window.setupStyles.calledOnce).to.be.true;
      expect(window.setupPlayerStat.calledOnce).to.be.true;
      expect(document.getElementById('sidebar').style.display).to.not.equal('none');
      expect(document.body.classList.contains('sidebar-open')).to.be.true;
    });

    it('adds the permalink button, its link made on mouseover and click', () => {
      window.setupSidebar();
      const button = IITC.toolbox.addButton.firstCall.args[0];
      expect(button).to.include({ id: 'permalink', label: 'Permalink', title: 'URL link to this map view' });
      const link = document.createElement('a');
      button.mouseover.call(link);
      expect(link.href).to.equal('https://link/');
      expect(IITC.portal.display.makePermalink.firstCall.args).to.deep.equal([null, true]);
      expect(button.action).to.equal(button.mouseover);
    });

    it('sets up the artifacts and the region scoreboard', () => {
      window.setupSidebar();
      expect(window.artifact.setup.calledOnce).to.be.true;
      expect(window.RegionScoreboardSetup.calledOnce).to.be.true;
    });

    it('renders the selected portal again when it is added, or its details are loaded', () => {
      window.setupSidebar();
      const display = IITC.portal.display;
      hooks.portalAdded.forEach((f) => f({ portal: { options: { guid: 'other' } } }));
      hooks.portalAdded.forEach((f) => f({ portal: { options: { guid: 'selected' } } }));
      expect(display.renderDetails.args).to.deep.equal([['selected']]);

      const portal = { title: 'Portal' };
      hooks.portalDetailLoaded.forEach((f) => f({ guid: 'selected', success: false, portal }));
      hooks.portalDetailLoaded.forEach((f) => f({ guid: 'other', success: true, portal }));
      hooks.portalDetailLoaded.forEach((f) => f({ guid: 'selected', success: true, portal }));
      expect(display.renderToSidebar.args).to.deep.equal([[portal]]);
    });
  });

  describe('portal image', () => {
    const preview = () => {
      document
        .getElementById('portaldetails')
        .insertAdjacentHTML(
          'beforeend',
          '<h3 id="portaltitle"><span class="value">My Portal</span></h3><div class="imgpreview"><span id="level">8</span><img class="hide" src="https://img/p.png"></div>'
        );
      return document.querySelector('.imgpreview');
    };

    it('opens in a dialog on the desktop, on a click on the preview or the level, also through jQuery', () => {
      IITC.utils.isSmartphone = () => false;
      globalThis.L = {
        ...stubL,
        DomUtil: { create: (tag, cls, parent) => parent?.appendChild(document.createElement(tag)) || document.createElement(tag) },
        DomEvent: { on() {}, disableClickPropagation() {} },
        Control: {
          extend: () =>
            class {
              addTo() {}
            },
        },
      };
      window.setupSidebar();
      const element = preview();

      $(element).trigger('click');
      expect(window.dialog.calledOnce).to.be.true;
      const options = window.dialog.firstCall.args[0];
      // the title is the innerText of the portal title, which jsdom does not have
      expect(options).to.include({ id: 'iitc-portal-image', width: 500 });
      expect(options.title).to.be.a('string');
      expect(options.html.src).to.equal('https://img/p.png');

      document.getElementById('level').click();
      expect(window.dialog.calledTwice).to.be.true;
    });

    it('scrolls to the full image on a smartphone, not on a click on the level', () => {
      window.setupSidebar();
      document.getElementById('sidebar').insertAdjacentHTML('beforeend', '<img class="fullimg" src="https://img/p.png">');
      const scrollTo = (document.getElementById('sidebar').scrollTo = sinon.spy());
      const element = preview();

      document.getElementById('level').click();
      expect(scrollTo.called).to.be.false;
      $(element).trigger('click');
      expect(scrollTo.calledOnce).to.be.true;
      expect(scrollTo.firstCall.args[0]).to.include({ behavior: 'smooth' });
      expect(window.dialog.called).to.be.false;
    });
  });
});
