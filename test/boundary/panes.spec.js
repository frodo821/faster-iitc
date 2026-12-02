import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the panes: what window.show and window.hideall do to the page elements plugins look at or style,
 * window.currentPane, and the paneChanged hook. Baseline: upstream (see ./deviations.js).
 */

let show;
let hideall;

before(async () => {
  await import('../../core/code/utils.js');
  await import('../../core/code/popover.js');
  await import('../../core/code/panes.js');
  // other suites replace these with stubs
  show = window.show;
  hideall = window.hideall;
});

// the elements of the page, as core/total-conversion-build.js writes them, plus the selects of a highlighter and of farms-find
const PAGE = [
  '<div id="map"></div>',
  '<div id="chatcontrols" style="display:none"><a data-channel="map">map</a><a data-channel="info">info</a></div>',
  '<div id="chat" style="display:none"></div>',
  '<form id="chatinput" style="display:none"></form>',
  '<div id="scrollwrapper"><div id="sidebar"></div></div>',
  '<div id="updatestatus"><div id="innerstatus"></div></div>',
  '<select id="portal_highlight_select"></select>',
  '<select id="farm_level_select"></select>',
].join('');

const display = (id) => document.getElementById(id).style.display;

describe('boundary: panes', () => {
  let saved;

  beforeEach(() => {
    saved = { show: window.show, hideall: window.hideall, runHooks: window.runHooks, statusbar: IITC.statusbar, chat: IITC.chat, portal: IITC.portal };
    window.show = show;
    window.hideall = hideall;
    document.body.innerHTML = PAGE;
    window.currentPane = '';
    window.runHooks = sinon.spy();
    IITC.statusbar = { show: sinon.spy(), hide: sinon.spy() };
    IITC.chat = { getChannelDesc: (id) => (id === 'all' ? { id } : undefined), show: sinon.spy() };
    IITC.portal = { ...IITC.portal, display: { resetScroll: sinon.spy() } };
  });

  afterEach(() => {
    sinon.restore();
    Object.assign(window, { show: saved.show, hideall: saved.hideall, runHooks: saved.runHooks });
    Object.assign(IITC, { statusbar: saved.statusbar, chat: saved.chat, portal: saved.portal });
    document.body.innerHTML = '';
  });

  it('starts with no current pane', () => {
    expect(window).to.have.property('currentPane');
  });

  describe('hideall', () => {
    it('hides the chat, the sidebar, the selects, the status bar and the map', () => {
      window.hideall();
      for (const id of ['chatcontrols', 'chat', 'chatinput', 'scrollwrapper', 'portal_highlight_select', 'farm_level_select']) {
        expect(display(id), id).to.equal('none');
      }
      const map = document.getElementById('map');
      expect(map.style.visibility).to.equal('hidden');
      expect(map.style.opacity).to.equal('0');
      expect(IITC.statusbar.hide.calledOnce).to.be.true;
    });

    it('closes the popover', () => {
      const close = sinon.spy(IITC.popover, 'close');
      window.hideall();
      expect(close.calledOnce).to.be.true;
    });

    it('does not mind elements that are not on the page', () => {
      document.body.innerHTML = '<div id="map"></div>';
      expect(() => window.hideall()).to.not.throw();
    });
  });

  describe('show', () => {
    it('shows the map with the status bar and the selects', () => {
      window.show('map');
      const map = document.getElementById('map');
      expect(map.style.visibility).to.equal('visible');
      expect(map.style.opacity).to.equal('1');
      expect(display('portal_highlight_select')).to.not.equal('none');
      expect(display('farm_level_select')).to.not.equal('none');
      expect(display('scrollwrapper')).to.equal('none');
      expect(IITC.statusbar.show.calledOnce).to.be.true;
    });

    it('shows the sidebar on info, scrolled back to the top, the map hidden', () => {
      window.show('info');
      expect(display('scrollwrapper')).to.not.equal('none');
      expect(document.getElementById('map').style.visibility).to.equal('hidden');
      expect(IITC.portal.display.resetScroll.calledOnce).to.be.true;
    });

    it('sets window.currentPane and fires paneChanged with the id, only when the pane changes', () => {
      window.show('info');
      expect(window.currentPane).to.equal('info');
      expect(window.runHooks.calledOnceWithExactly('paneChanged', 'info')).to.be.true;
      window.show('info');
      expect(window.runHooks.calledOnce).to.be.true;
      window.show('map');
      expect(window.runHooks.lastCall.args).to.deep.equal(['paneChanged', 'map']);
    });

    it('fires paneChanged after hiding the panes, and before showing the new one', () => {
      const states = [];
      window.runHooks = () => states.push([display('scrollwrapper'), document.getElementById('map').style.visibility]);
      window.show('map');
      expect(states).to.deep.equal([['none', 'hidden']]);
    });

    it('lets a plugin pane leave everything hidden', () => {
      window.show('plugin-pane');
      expect(window.currentPane).to.equal('plugin-pane');
      expect(display('scrollwrapper')).to.equal('none');
      expect(document.getElementById('map').style.visibility).to.equal('hidden');
    });

    it('shows elements hidden by a plugin through jQuery again', () => {
      window.show('info');
      $('#portal_highlight_select, #farm_level_select').hide();
      window.show('map');
      expect($('#portal_highlight_select').css('display')).to.not.equal('none');
      expect($('#farm_level_select').css('display')).to.not.equal('none');
    });
  });
});
