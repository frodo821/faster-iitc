import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { UPSTREAM, deviations, expected } from './deviations.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

const UPSTREAM_SHORT_NAMES = [
  'portal shield',
  'force amp',
  'link amp',
  'heatsink',
  'multihack',
  'turret',
  'unusual object',
  'resonator',
  'xmp burster',
  'power cube',
  'media',
  'ultra strike',
];

/**
 * Boundary of passcode redeeming: the tables plugins read and extend (REDEEM_SHORT_NAMES, REDEEM_STATUSES), the HTML of
 * formatPasscodeLong and formatPasscodeShort, the dialogs handleRedeemResponse opens, and the request setupRedeem sends
 * from the #redeem field.
 * Baseline: upstream (see ./deviations.js).
 */

const NAMES = ['REDEEM_SHORT_NAMES', 'REDEEM_STATUSES', 'handleRedeemResponse', 'formatPasscodeLong', 'formatPasscodeShort', 'setupRedeem'];

const REWARDS = {
  xm: '1000',
  ap: '500',
  other: ['Some <thing>'],
  inventory: [
    { name: 'Resonator', awards: [{ level: 8, count: 2 }] },
    { name: 'Power Cube', awards: [{ level: 3, count: 1 }] },
    { name: 'Portal Shield', awards: [{ level: 0, count: 3 }] },
    { name: 'Fancy Capsule', awards: [{ level: 0, count: 1 }] },
    { name: 'Odd Item', awards: [{ level: 2, count: 4 }] },
  ],
};

const SHORT_REWARDS = { ...REWARDS, other: undefined };

describe('boundary: passcode redeeming', () => {
  let api;
  let saved;
  let dialogs;
  let optionValues;

  before(async () => {
    await import('../../core/code/utils.js');
    const outside = Object.fromEntries(NAMES.map((name) => [name, window[name]]));
    await import('../../core/code/redeeming.js');
    api = Object.fromEntries(NAMES.map((name) => [name, window[name]]));
    Object.assign(window, outside);
  });

  beforeEach(() => {
    saved = {
      ...Object.fromEntries(NAMES.map((name) => [name, window[name]])),
      dialog: window.dialog,
      postAjax: window.postAjax,
      setupPlayerStat: window.setupPlayerStat,
      PLAYER: window.PLAYER,
      options: IITC.options,
    };
    Object.assign(window, api);
    dialogs = [];
    window.dialog = (options) => {
      dialogs.push(options);
      return $('<div>');
    };
    optionValues = {};
    IITC.options = {
      get: sinon.spy((key) => optionValues[key]),
      set: sinon.spy((key, value) => {
        optionValues[key] = value;
      }),
    };
  });

  afterEach(() => {
    sinon.restore();
    Object.assign(window, saved);
    IITC.options = saved.options;
    document.getElementById('redeem')?.remove();
  });

  it('offers its functions with the same arity, and its tables', () => {
    expect(window.handleRedeemResponse.length).to.equal(3);
    expect(window.formatPasscodeLong.length).to.equal(1);
    expect(window.formatPasscodeShort.length).to.equal(1);
    expect(window.setupRedeem.length).to.equal(0);
    const added = Object.fromEntries(Object.entries(window.REDEEM_SHORT_NAMES).filter(([name]) => !UPSTREAM_SHORT_NAMES.includes(name)));
    expect(added).to.deep.equal(expected('redeemShortNamesAdded'));
    expect(window.REDEEM_SHORT_NAMES).to.include({
      'portal shield': 'S',
      'force amp': 'FA',
      'link amp': 'LA',
      heatsink: 'H',
      multihack: 'M',
      turret: 'T',
      'unusual object': 'U',
      resonator: 'R',
      'xmp burster': 'X',
      'power cube': 'C',
      media: 'M',
      'ultra strike': 'US',
    });
    expect(window.REDEEM_STATUSES).to.deep.equal({
      429: 'You have been rate-limited by the server. Wait a bit and try again.',
      500: 'Internal server error',
    });
  });

  describe('formatPasscodeLong', () => {
    it('lists every reward, escaping what comes from the server', () => {
      expect(window.formatPasscodeLong(REWARDS)).to.equal(
        '<p><strong>Passcode confirmed. Acquired items:</strong></p><ul class="redeemReward">' +
          '<li>Some &lt;thing&gt;</li>' +
          '<li>1000 XM</li>' +
          '<li>500 AP</li>' +
          '<li>2x <span class="itemlevel" style="color:#9627F4">L8</span> Resonator</li>' +
          '<li>1x <span class="itemlevel" style="color:#FF7315">L3</span> Power Cube</li>' +
          '<li>3x Portal Shield</li>' +
          '<li>1x Fancy Capsule</li>' +
          '<li>4x <span class="itemlevel" style="color:#FFA630">L2</span> Odd Item</li>' +
          '</ul>'
      );
    });

    it('leaves out what is not there', () => {
      expect(window.formatPasscodeLong({ xm: 0, ap: 0 })).to.equal('<p><strong>Passcode confirmed. Acquired items:</strong></p><ul class="redeemReward"></ul>');
    });
  });

  // `other` is covered by its own test below: upstream throws on it (see deviations.passcodeShortOther)
  describe('formatPasscodeShort', () => {
    it('uses the short names, levels and counts', () => {
      expect(window.formatPasscodeShort(SHORT_REWARDS)).to.equal(
        '<p class="redeemReward">' +
          '1000 XM, 500 AP, ' +
          '2&nbsp;<span class="itemlevel" style="color:#9627F4">R8</span>, ' +
          '<span class="itemlevel" style="color:#FF7315">C3</span>, ' +
          '3&nbsp;S, ' +
          'Fancy Capsule, ' +
          '4&nbsp;<span class="itemlevel" style="color:#FFA630">L2</span> Odd Item' +
          '</p>'
      );
    });

    it(`other rewards: ${UPSTREAM ? deviations.passcodeShortOther.upstream : deviations.passcodeShortOther.fork}`, () => {
      const format = () => window.formatPasscodeShort({ xm: 0, ap: 0, other: ['Some <thing>', 'More'] });
      if (UPSTREAM) expect(format).to.throw();
      else expect(format()).to.equal('<p class="redeemReward">Some &lt;thing&gt;, More</p>');
    });

    it('reads REDEEM_SHORT_NAMES when it runs, so plugins can add names', () => {
      window.REDEEM_SHORT_NAMES = { ...api.REDEEM_SHORT_NAMES, 'fancy capsule': 'FC' };
      expect(window.formatPasscodeShort({ inventory: [{ name: 'Fancy Capsule', awards: [{ level: 0, count: 1 }] }] })).to.equal(
        '<p class="redeemReward">FC</p>'
      );
    });
  });

  describe('handleRedeemResponse', () => {
    it('shows the error the server gives', () => {
      window.handleRedeemResponse({ error: 'Invalid passcode' }, 'success', { passcode: 'abc' });
      expect(dialogs).to.deep.equal([{ title: 'Error: abc', html: '<strong>Invalid passcode</strong>' }]);
    });

    it('shows an error without rewards', () => {
      window.handleRedeemResponse({}, 'success', { passcode: 'abc' });
      expect(dialogs).to.deep.equal([{ title: 'Error: abc', html: '<strong>An unexpected error occured</strong>' }]);
    });

    it('takes the player data the server sends', () => {
      const setupPlayerStat = sinon.spy();
      window.setupPlayerStat = setupPlayerStat;
      const playerData = { nickname: 'new' };
      window.handleRedeemResponse({ rewards: {}, playerData }, 'success', { passcode: 'abc' });
      expect(window.PLAYER === playerData).to.be.true;
      expect(setupPlayerStat.calledOnce).to.be.true;
    });

    it('shows the rewards in the format of the option, long when unknown, with a button to the other', () => {
      window.handleRedeemResponse({ rewards: SHORT_REWARDS }, 'success', { passcode: 'abc' });
      expect(IITC.options.get.calledWith('iitc.passcodeFormat')).to.be.true;
      expect(dialogs).to.have.length(1);
      expect(dialogs[0].title).to.equal('Passcode: abc');
      expect(dialogs[0].html).to.equal(window.formatPasscodeLong(SHORT_REWARDS));
      expect(Object.keys(dialogs[0].buttons)).to.deep.equal(['SHORT']);

      optionValues['iitc.passcodeFormat'] = 'short';
      window.handleRedeemResponse({ rewards: SHORT_REWARDS }, 'success', { passcode: 'abc' });
      expect(dialogs[1].html).to.equal(window.formatPasscodeShort(SHORT_REWARDS));
      expect(Object.keys(dialogs[1].buttons)).to.deep.equal(['LONG']);
    });

    it('closes the dialog, stores the format and shows the rewards again from the button', () => {
      const data = { rewards: SHORT_REWARDS };
      const jqXHR = { passcode: 'abc' };
      window.handleRedeemResponse(data, 'success', jqXHR);
      const handle = sinon.spy(window, 'handleRedeemResponse');
      // the button runs on the element of the jQuery UI dialog
      const box = document.createElement('div');
      const own = $.fn.dialog;
      const dialog = sinon.spy();
      $.fn.dialog = function (...args) {
        dialog(this[0], ...args);
        return this;
      };
      try {
        dialogs[0].buttons.SHORT.call(box);
      } finally {
        $.fn.dialog = own;
        if (!own) delete $.fn.dialog;
      }
      expect(dialog.calledOnceWith(box, 'close')).to.be.true;
      expect(dialog.calledBefore(IITC.options.set)).to.be.true;
      expect(IITC.options.set.calledWith('iitc.passcodeFormat', 'short')).to.be.true;
      expect(handle.calledWith(data, 'success', jqXHR)).to.be.true;
      expect(dialogs[1].html).to.equal(window.formatPasscodeShort(SHORT_REWARDS));
    });
  });

  describe('setupRedeem', () => {
    let field;
    let postAjax;
    let request;

    beforeEach(() => {
      document.body.insertAdjacentHTML('beforeend', '<input id="redeem">');
      field = document.getElementById('redeem');
      request = {};
      postAjax = sinon.spy(() => request);
      window.postAjax = postAjax;
      window.setupRedeem();
    });

    // a key typed in the field, as the browser dispatches it
    const enter = (value, which = 13) => {
      field.value = value;
      const event = new document.defaultView.KeyboardEvent('keypress', { bubbles: true, cancelable: true, keyCode: which, charCode: which, which });
      field.dispatchEvent(event);
    };

    it('sends the passcode on Enter, without non-printable characters, and keeps it on the request', () => {
      enter('ab\u0007céd');
      expect(postAjax.calledOnce).to.be.true;
      const [action, data, success] = postAjax.firstCall.args;
      expect(action).to.equal('redeemReward');
      expect(data).to.deep.equal({ passcode: 'abcd' });
      expect(success === window.handleRedeemResponse).to.be.true;
      expect(request.passcode).to.equal('abcd');
    });

    it('ignores other keys and empty passcodes', () => {
      enter('abc', 65);
      enter('\u0007');
      expect(postAjax.called).to.be.false;
    });

    it('shows why the request failed', () => {
      enter('abc');
      const failure = postAjax.firstCall.args[3];
      failure({ status: 429 });
      failure({ status: 418 });
      failure({});
      expect(dialogs).to.deep.equal([
        { title: 'Request failed: abc', html: '<strong>The HTTP request failed.</strong> ' + window.REDEEM_STATUSES[429] + ' (HTTP 429)' },
        { title: 'Request failed: abc', html: '<strong>The HTTP request failed.</strong> The server indicated an error. (HTTP 418)' },
        { title: 'Request failed: abc', html: '<strong>The HTTP request failed.</strong> No status code was returned.' },
      ]);
    });

    it(`a blocked request, with no response: ${UPSTREAM ? deviations.redeemBlockedRequest.upstream : deviations.redeemBlockedRequest.fork}`, () => {
      enter('abc');
      const failure = postAjax.firstCall.args[3];
      if (UPSTREAM) return expect(() => failure(null)).to.throw();
      failure(null);
      expect(dialogs).to.deep.equal([{ title: 'Request failed: abc', html: '<strong>The HTTP request failed.</strong> No status code was returned.' }]);
    });
  });
});
