import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin } from './_run-plugin.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

describe('privacy-view', () => {
  const saved = {};
  let controls, privacyView;

  before(() => {
    Object.assign(saved, { utils: IITC.utils, chat: IITC.chat, toolbox: IITC.toolbox, startRefreshTimeout: window.startRefreshTimeout });
  });
  after(() => {
    Object.assign(IITC, { utils: saved.utils, chat: saved.chat, toolbox: saved.toolbox });
    window.startRefreshTimeout = saved.startRefreshTimeout;
  });

  beforeEach(() => {
    controls = document.createElement('div');
    controls.id = 'chatcontrols';
    controls.innerHTML = '<a id="other">other</a>';
    document.body.append(controls);
    document.body.classList.remove('privacy_active');
    IITC.chat = { getActive: sinon.stub().returns('all'), chooseTab: sinon.spy() };
    IITC.toolbox = { addButton: sinon.spy(), updateButton: sinon.spy() };
    window.startRefreshTimeout = sinon.spy();
  });
  afterEach(() => {
    controls.remove();
    sinon.restore();
  });

  const load = (smartphone) => {
    IITC.utils = { ...saved.utils, isSmartphone: () => smartphone };
    const { setup } = runPlugin('privacy-view');
    privacyView = window.plugin.privacyView;
    setup();
  };
  const toggle = () => document.getElementById('privacytoggle');

  it('adds a toggle to the chat controls, and starts active', () => {
    load(false);
    expect(controls.firstElementChild).to.equal(toggle());
    expect(toggle().tagName).to.equal('A');
    expect(toggle().getAttribute('accesskey')).to.equal('9');
    expect(toggle().getAttribute('data-popover')).to.equal('[9]');
    expect(toggle().textContent).to.equal('Privacy active');
    expect(privacyView.is_active).to.be.true;
    expect(document.body.classList.contains('privacy_active')).to.be.true;
    const style = [...document.head.querySelectorAll('style')].at(-1);
    expect(style.textContent).to.match(/^\.privacy_active #playerstat \{ display: none; \}body:not\(\.smartphone\)/);
    expect(window.startRefreshTimeout.called).to.be.false;
  });

  it('toggles on click, and shows the chat again when inactive', () => {
    load(false);
    toggle().click();
    expect(privacyView.is_active).to.be.false;
    expect(toggle().textContent).to.equal('Privacy inactive');
    expect(document.body.classList.contains('privacy_active')).to.be.false;
    expect(IITC.chat.chooseTab.args).to.deep.equal([['all']]);
    expect(window.startRefreshTimeout.args).to.deep.equal([[100]]);

    // jQuery's trigger reaches the handler too
    $('#privacytoggle').trigger('click');
    expect(privacyView.is_active).to.be.true;
    expect(toggle().textContent).to.equal('Privacy active');
  });

  it('calls the toggle of window.plugin, which may be replaced', () => {
    load(false);
    const replaced = sinon.spy();
    privacyView.toggle = replaced;
    toggle().click();
    expect(replaced.calledOnce).to.be.true;
  });

  it('uses a toolbox button on smartphones', () => {
    load(true);
    expect(toggle()).to.be.null;
    expect(IITC.toolbox.addButton.args).to.deep.equal([
      [{ id: 'privacytoggle', label: 'Permalink', title: '[9]', action: privacyView.toggle, accesskey: '9' }],
    ]);
    expect(IITC.toolbox.updateButton.args).to.deep.equal([['privacytoggle', { label: 'Privacy active' }]]);
    privacyView.toggle();
    expect(IITC.toolbox.updateButton.lastCall.args).to.deep.equal(['privacytoggle', { label: 'Privacy inactive' }]);
    expect(window.startRefreshTimeout.called).to.be.false;
  });
});
