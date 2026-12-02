import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of the requests to the Intel server: window.postAjax, what it gives jQuery.ajax and the callbacks,
 * the failure count, and the prompts that block requests (outOfDateUserPrompt, userLoggedOutPrompt).
 * Baseline: upstream (see ./deviations.js).
 *
 * The module replaces the postAjax mock other specs rely on, so its globals are put in place for each test only.
 */

const KEYS = ['postAjax', 'outOfDateUserPrompt', 'userLoggedOutPrompt'];

const pick = (keys) => Object.fromEntries(keys.map((key) => [key, window[key]]));

let real;

describe('boundary: postAjax', () => {
  let saved;
  let clock;
  let ajax;
  let jqXHR;
  let options;

  before(async () => {
    const mocks = pick(KEYS);
    await import('../../core/code/send_request.js');
    real = pick(KEYS);
    Object.assign(window, mocks);
  });

  beforeEach(() => {
    saved = pick([
      ...KEYS,
      'requests',
      'failedRequestCount',
      'latestFailedRequestTime',
      'blockOutOfDateRequests',
      'niantic_params',
      'readCookie',
      'dialog',
      'isApp',
      'app',
    ]);
    Object.assign(window, real);
    window.requests = { add: sinon.spy(), remove: sinon.spy() };
    window.failedRequestCount = 0;
    delete window.latestFailedRequestTime;
    delete window.blockOutOfDateRequests;
    window.niantic_params = { CURRENT_VERSION: 'abc123' };
    window.readCookie = sinon.stub().withArgs('csrftoken').returns('token');
    window.dialog = sinon.spy();
    clock = sinon.useFakeTimers({ now: 10000000, toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    jqXHR = { abort() {} };
    ajax = sinon.stub($, 'ajax').callsFake((o) => {
      options = o;
      return jqXHR;
    });
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete window[key];
      else window[key] = value;
    }
  });

  const succeed = (data) => options.success.forEach((f) => f.call(options.context, data, 'success', jqXHR));
  const fail = (textStatus, errorThrown) => options.error.forEach((f) => f.call(options.context, jqXHR, textStatus, errorThrown));

  it('posts JSON to /r/<action> with the version, and returns the jqXHR it tracks', () => {
    const data = { a: 1, b: [2], c: undefined };
    const result = window.postAjax(
      'getThing',
      data,
      () => {},
      () => {}
    );
    expect(result).to.equal(jqXHR);
    expect(ajax.calledOnce).to.be.true;
    expect(options.url).to.equal('/r/getThing');
    expect(options.type).to.equal('POST');
    expect(options.data).to.equal('{"a":1,"b":[2],"v":"abc123"}');
    expect(options.context).to.equal(data);
    expect(options.dataType).to.equal('json');
    expect(options.contentType).to.equal('application/json; charset=utf-8');
    expect(options.success).to.be.an('array').with.length(1);
    expect(options.error).to.be.an('array').with.length(1);
    expect(data).to.not.have.property('v');
    expect(window.requests.add.calledOnceWith(jqXHR)).to.be.true;
  });

  it('sends the CSRF token from the csrftoken cookie', () => {
    window.postAjax('getThing', {}, () => {});
    const req = { setRequestHeader: sinon.spy() };
    options.beforeSend(req);
    expect(req.setRequestHeader.calledOnceWith('X-CSRFToken', 'token')).to.be.true;
  });

  it('gives the data to the success callback, after untracking the request', () => {
    const success = sinon.spy();
    const error = sinon.spy();
    window.postAjax('getThing', {}, success, error);
    const data = { result: [1] };
    succeed(data);
    expect(window.requests.remove.calledOnceWith(jqXHR)).to.be.true;
    expect(success.calledOnceWith(data, 'success', jqXHR)).to.be.true;
    expect(error.called).to.be.false;
  });

  it('treats an "out of date" answer as a failure, and asks to reload', () => {
    const success = sinon.spy();
    const error = sinon.spy();
    window.postAjax('getThing', {}, success, error);
    succeed({ error: 'out of date' });
    expect(success.called).to.be.false;
    expect(error.calledOnceWith(jqXHR, 'success', "data.error == 'out of date'")).to.be.true;
    expect(window.failedRequestCount).to.equal(1);
    expect(window.blockOutOfDateRequests).to.equal(true);
    expect(window.dialog.calledOnce).to.be.true;
    expect(window.dialog.firstCall.args[0].title).to.equal('Reload IITC');
  });

  it('counts a failure, notes its time, and passes it on', () => {
    const error = sinon.spy();
    window.postAjax('getThing', {}, () => {}, error);
    fail('error', 'Bad Gateway');
    expect(window.requests.remove.calledOnceWith(jqXHR)).to.be.true;
    expect(window.failedRequestCount).to.equal(1);
    expect(window.latestFailedRequestTime).to.equal(Date.now());
    expect(error.calledOnceWith(jqXHR, 'error', 'Bad Gateway')).to.be.true;
    expect(window.dialog.called).to.be.false;
  });

  it('takes a failure without an error callback', () => {
    window.postAjax('getThing', {}, () => {});
    fail('error', 'Bad Gateway');
    expect(window.failedRequestCount).to.equal(1);
  });

  it('asks to log in when the answer is not JSON', () => {
    window.postAjax(
      'getThing',
      {},
      () => {},
      () => {}
    );
    fail('parsererror', new SyntaxError('Unexpected token <'));
    expect(window.blockOutOfDateRequests).to.equal(true);
    expect(window.dialog.calledOnce).to.be.true;
    expect(window.dialog.firstCall.args[0].title).to.equal('Log into Intel');
  });

  it('forgets the failures after two minutes without one', () => {
    window.failedRequestCount = 4;
    window.latestFailedRequestTime = Date.now() - 119 * 1000;
    window.postAjax('getThing', {}, () => {});
    expect(window.failedRequestCount).to.equal(4);

    window.latestFailedRequestTime = Date.now() - 121 * 1000;
    window.postAjax('getThing', {}, () => {});
    expect(window.failedRequestCount).to.equal(0);
    expect(window.latestFailedRequestTime).to.be.undefined;
  });

  it('sends nothing while requests are blocked, and fails later', () => {
    window.blockOutOfDateRequests = true;
    const error = sinon.spy();
    expect(window.postAjax('getThing', {}, () => {}, error)).to.be.undefined;
    expect(ajax.called).to.be.false;
    expect(window.failedRequestCount).to.equal(1);
    expect(window.latestFailedRequestTime).to.equal(Date.now());
    expect(error.called).to.be.false;
    clock.tick(10);
    expect(error.calledOnceWith(null, undefined, 'window.blockOutOfDateRequests is set')).to.be.true;
  });

  for (const [prompt, title] of [
    ['outOfDateUserPrompt', 'Reload IITC'],
    ['userLoggedOutPrompt', 'Log into Intel'],
  ]) {
    describe(prompt, () => {
      it('blocks requests while its dialog is open, and shows it once', () => {
        window[prompt]();
        window[prompt]();
        expect(window.dialog.calledOnce).to.be.true;
        const box = window.dialog.firstCall.args[0];
        expect(box.title).to.equal(title);
        expect(box.html).to.be.a('string');
        expect(window.blockOutOfDateRequests).to.equal(true);
        box.close();
        expect(window).to.not.have.property('blockOutOfDateRequests');
      });

      it('reloads through the app when there is one', () => {
        window.isApp = true;
        window.app = { reloadIITC: sinon.spy() };
        window[prompt]();
        window.dialog.firstCall.args[0].buttons.RELOAD();
        expect(window.app.reloadIITC.calledOnce).to.be.true;
      });
    });
  }
});
