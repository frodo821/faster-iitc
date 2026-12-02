import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of the hooks: window.addHook / removeHook / runHooks, and window._hooks, which plugins read and change
 * directly. Baseline: upstream (see ./deviations.js).
 */

before(async () => {
  await import('../../core/code/hooks.js');
});

describe('boundary: hooks', () => {
  let saved;
  beforeEach(() => {
    saved = window._hooks;
    window._hooks = {};
  });
  afterEach(() => {
    window._hooks = saved;
    sinon.restore();
  });

  it('keeps the stubs plugins may still call', () => {
    expect(window.VALID_HOOKS).to.be.an('array');
    expect(window.pluginCreateHook).to.be.a('function');
    expect(window.pluginCreateHook('anything')).to.be.undefined;
  });

  it('keeps the handlers in window._hooks, an array by event, in the order added', () => {
    const a = () => {};
    const b = () => {};
    window.addHook('someEvent', a);
    window.addHook('someEvent', b);
    expect(window._hooks.someEvent).to.deep.equal([a, b]);
  });

  it('refuses a handler that is not a function', () => {
    expect(() => window.addHook('someEvent', 'nope')).to.throw('Callback must be a function.');
    expect(() => window.removeHook('someEvent', null)).to.throw('Callback must be a function.');
  });

  it('runs the handlers in order with the data, and tells whether none stopped', () => {
    const calls = [];
    window.addHook('someEvent', (data) => calls.push(['a', data]));
    window.addHook('someEvent', (data) => calls.push(['b', data]));
    const data = { x: 1 };
    expect(window.runHooks('someEvent', data)).to.equal(true);
    expect(calls).to.deep.equal([
      ['a', data],
      ['b', data],
    ]);
  });

  it('gives true for an event nobody listens to', () => {
    expect(window.runHooks('nobodyListens', {})).to.equal(true);
  });

  it('stops at a handler giving false, and gives false', () => {
    const later = sinon.spy();
    window.addHook('someEvent', () => false);
    window.addHook('someEvent', later);
    expect(window.runHooks('someEvent')).to.equal(false);
    expect(later.called).to.be.false;
  });

  it('goes on after a handler throws, logging it', () => {
    const later = sinon.spy();
    window.addHook('someEvent', () => {
      throw new Error('broken');
    });
    window.addHook('someEvent', later);
    expect(window.runHooks('someEvent')).to.equal(true);
    expect(later.calledOnce).to.be.true;
  });

  it('reads window._hooks at each run: a plugin may replace the list', () => {
    const replaced = sinon.spy();
    window.addHook('someEvent', () => {});
    window._hooks.someEvent = [replaced];
    window.runHooks('someEvent', 1);
    expect(replaced.calledOnceWith(1)).to.be.true;
  });

  it('does not call, in the same run, a handler added while running', () => {
    const added = sinon.spy();
    window.addHook('someEvent', () => window.addHook('someEvent', added));
    window.runHooks('someEvent');
    expect(added.called).to.be.false;
    window._hooks.someEvent.length = 1;
  });

  it('removes a handler, and the next run does not call it', () => {
    const a = sinon.spy();
    const b = sinon.spy();
    window.addHook('someEvent', a);
    window.addHook('someEvent', b);
    window.removeHook('someEvent', a);
    expect(window._hooks.someEvent).to.deep.equal([b]);
    window.runHooks('someEvent');
    expect(a.called).to.be.false;
    expect(b.calledOnce).to.be.true;
  });

  it('removing while running: the run goes on over the others, and the list becomes a new array', () => {
    const calls = [];
    const b = () => calls.push('b');
    const c = () => calls.push('c');
    const a = () => {
      calls.push('a');
      window.removeHook('someEvent', b);
    };
    window.addHook('someEvent', a);
    window.addHook('someEvent', b);
    window.addHook('someEvent', c);
    const before = window._hooks.someEvent;
    window.runHooks('someEvent');
    // b is skipped in this run, as its place holds a no-op
    expect(calls).to.deep.equal(['a', 'c']);
    expect(window._hooks.someEvent).to.not.equal(before);
    expect(window._hooks.someEvent).to.deep.equal([a, c]);
  });

  it('a handler can remove itself while running', () => {
    const calls = [];
    const once = () => {
      calls.push('once');
      window.removeHook('someEvent', once);
    };
    window.addHook('someEvent', once);
    window.addHook('someEvent', () => calls.push('other'));
    window.runHooks('someEvent');
    window.runHooks('someEvent');
    expect(calls).to.deep.equal(['once', 'other', 'other']);
  });

  it('removing a handler that is not there changes nothing', () => {
    const a = () => {};
    window.addHook('someEvent', a);
    window.removeHook('someEvent', () => {});
    window.removeHook('otherEvent', a);
    expect(window._hooks.someEvent).to.deep.equal([a]);
    expect(window._hooks.otherEvent).to.be.undefined;
  });
});
