import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of the idle state: window.idleTime, window._idleTimeLimit, window._onResumeFunctions, which plugins
 * read and change, isIdle / idleReset / idleSet / addResumeFunction, and the activity setupIdle listens to.
 * Baseline: upstream (see ./deviations.js).
 */

const view = document.defaultView;

before(async () => {
  await import('../../core/code/idle.js');
});

describe('boundary: idle', () => {
  before(() => {
    window.setupIdle();
  });

  beforeEach(() => {
    window.idleTime = 0;
    window._idleTimeLimit = window.MAX_IDLE_TIME;
    window._onResumeFunctions = [];
    // a known pointer position to move from
    document.body.dispatchEvent(new view.MouseEvent('mousemove', { bubbles: true, clientX: 1000, clientY: 1000 }));
  });

  afterEach(() => {
    window.idleTime = 0;
    window._idleTimeLimit = window.MAX_IDLE_TIME;
    window._onResumeFunctions = [];
  });

  it('is idle once the idle time reaches the limit', () => {
    window.idleTime = window.MAX_IDLE_TIME - 1;
    expect(window.isIdle()).to.be.false;
    window.idleTime = window.MAX_IDLE_TIME;
    expect(window.isIdle()).to.be.true;
  });

  it('goes idle at once with idleSet', () => {
    window.idleSet();
    expect(window._idleTimeLimit).to.equal(0);
    expect(window.isIdle()).to.be.true;
  });

  it('runs the resume functions in order when reset while idle, and restores the limit', () => {
    const calls = [];
    window.addResumeFunction(() => calls.push('a'));
    window.addResumeFunction(() => calls.push('b'));
    expect(window._onResumeFunctions).to.have.length(2);
    window.idleSet();
    window.idleReset();
    expect(calls).to.deep.equal(['a', 'b']);
    expect(window.idleTime).to.equal(0);
    expect(window._idleTimeLimit).to.equal(window.MAX_IDLE_TIME);
    expect(window.isIdle()).to.be.false;
  });

  it('runs the functions of window._onResumeFunctions as it is when resuming', () => {
    const replaced = sinon.spy();
    window.addResumeFunction(() => {});
    window._onResumeFunctions = [replaced];
    window.idleSet();
    window.idleReset();
    expect(replaced.calledOnce).to.be.true;
  });

  it('runs no resume function when reset while active', () => {
    const resume = sinon.spy();
    window.addResumeFunction(resume);
    window.idleTime = 50;
    window.idleReset();
    expect(resume.called).to.be.false;
    expect(window.idleTime).to.equal(0);
  });

  it('resumes on a key press in the page', () => {
    const resume = sinon.spy();
    window.addResumeFunction(resume);
    window.idleSet();
    document.body.dispatchEvent(new view.KeyboardEvent('keypress', { bubbles: true, key: 'a' }));
    expect(resume.calledOnce).to.be.true;
    expect(window.isIdle()).to.be.false;
  });

  it('resumes on a pointer move of more than 3 pixels, not less', () => {
    const resume = sinon.spy();
    window.addResumeFunction(resume);
    window.idleSet();
    document.body.dispatchEvent(new view.MouseEvent('mousemove', { bubbles: true, clientX: 1002, clientY: 1002 }));
    expect(resume.called).to.be.false;
    expect(window.isIdle()).to.be.true;
    document.body.dispatchEvent(new view.MouseEvent('mousemove', { bubbles: true, clientX: 1003, clientY: 1003 }));
    expect(resume.calledOnce).to.be.true;
    expect(window.isIdle()).to.be.false;
  });

  it('resumes on a move inside the page', () => {
    const inner = document.createElement('div');
    document.body.append(inner);
    window.idleSet();
    inner.dispatchEvent(new view.MouseEvent('mousemove', { bubbles: true, clientX: 0, clientY: 0 }));
    expect(window.isIdle()).to.be.false;
    inner.remove();
  });
});
