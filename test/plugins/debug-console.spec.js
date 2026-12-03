import { existsSync, readFileSync } from 'node:fs';
import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { transform } from 'esbuild';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
// the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled, once per spec: it keeps state
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/debug-console.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const load = () => new Function(`${code}\nreturn { setup };`)();

describe('debug-console', () => {
  let replaced;
  let channel;
  let setup;

  const rows = () => [...document.querySelectorAll('#chatdebug tr')].map((row) => [row.className, row.cells[1].textContent, row.cells[2].textContent]);

  beforeEach(() => {
    globalThis.location = { search: '' };
    replaced = { console: window.console, log: window.log, debug: window.debug, chat: IITC.chat, utils: IITC.utils, L: globalThis.L };
    channel = undefined;
    IITC.chat = {
      addChannel: (options) => (channel = options),
      keepScrollPosition: sinon.spy(),
      show: sinon.spy(),
    };
    IITC.utils = { ...IITC.utils, scrollBottom: () => 0, unixTimeToDateTimeString: (time) => `at ${time}` };
    globalThis.L = { extend: (dest, ...sources) => Object.assign(dest, ...sources) };
    window.console = { log: sinon.spy(), warn: sinon.spy(), error: sinon.spy(), debug: sinon.spy(), info: sinon.spy() };
    delete window.log;
    localStorage.clear();
    document.body.innerHTML = '<div id="chatdebug"><table></table></div>';
    ({ setup } = load());
  });

  afterEach(() => {
    delete globalThis.location;
    Object.assign(window, { console: replaced.console, log: replaced.log, debug: replaced.debug });
    IITC.chat = replaced.chat;
    IITC.utils = replaced.utils;
    globalThis.L = replaced.L;
    delete window.plugin.debug;
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  it('adds a debug channel that runs what is typed', () => {
    const before = window.console;
    setup();
    expect(setup.priority).to.equal('boot');
    expect(channel).to.include({ id: 'debug', name: 'Debug', inputPrompt: 'debug:', inputClass: 'debug' });
    expect(document.head.querySelector('style').type).to.equal('text/css');

    const native = window.console;
    // in a browser, console is window.console, which the plugin replaced
    const nodeConsole = globalThis.console;
    globalThis.console = window.console;
    try {
      channel.sendMessage(null, '1 + 2');
      expect(rows()).to.deep.equal([['log', 'log', '3']]);
      channel.sendMessage(null, '{ a: [1, "b"] }');
      expect(rows()[1]).to.deep.equal(['log', 'log', '{"a":[1,"b"]}']);
      // what is typed sees the plugin
      channel.sendMessage(null, 'typeof debugTab.renderLine');
      expect(rows()[2][2]).to.equal('function');
      channel.sendMessage(null, 'undefined');
      expect(rows()).to.have.length(3);
      expect(() => channel.sendMessage(null, '+')).to.throw(SyntaxError);
    } finally {
      globalThis.console = nodeConsole;
    }
    expect(window.console).to.not.equal(before);
    expect(native).to.equal(window.console);
  });

  it('renders what is logged, errors with their stack', () => {
    setup();
    const debug = window.plugin.debug;
    const circular = { name: 'x' };
    circular.self = circular;
    const error = new Error('boom');
    error.stack = 'Error: boom\n    at here';
    const plain = new TypeError('bad');
    plain.stack = '    at there';

    debug.console.log('text', 42, { a: 1 }, [1, 2]);
    debug.console.warn(circular);
    debug.console.error(error, { inner: plain });
    debug.console.info('i');
    debug.console.debug('d');
    debug.renderLine('log', [
      {
        toJSON: () => {
          throw new Error('no');
        },
        toString: () => 'obj',
      },
    ]);

    expect(rows()).to.deep.equal([
      ['log', 'log', 'text 42 {"a":1} [1,2]'],
      ['warning', 'warning', '{"name":"x","self":"[Circular]"}'],
      ['error', 'error', 'Error: boom\n    at here {"inner":"TypeError: bad\\n    at there"}'],
      ['info', 'info', 'i'],
      ['debug', 'debug', 'd'],
      ['log', 'log', 'error rendering: obj'],
    ]);
    const time = document.querySelector('#chatdebug time');
    expect(time.dataset.popover).to.equal(`at ${time.dataset.timestamp}`);
    expect(document.querySelector('#chatdebug mark').className).to.equal('log');
    expect(IITC.chat.keepScrollPosition.callCount).to.equal(6);
  });

  it('keeps 2000 rows', function () {
    // 2003 rows rendered in jsdom take a while
    this.timeout(20000);
    setup();
    for (let i = 0; i < 2003; i++) window.plugin.debug.console.log(i);
    const all = rows();
    expect(all).to.have.length(2000);
    expect(all[0][2]).to.equal('3');
  });

  it('logs to the console and to the tab, and never breaks the caller', () => {
    const native = window.console;
    setup();
    window.console.warn('w', 1);
    expect(native.warn.calledOnceWith('w', 1)).to.be.true;
    expect(rows()).to.deep.equal([['warning', 'warning', 'w 1']]);

    document.body.innerHTML = '';
    expect(() => window.console.log('lost')).to.not.throw();
    expect(native.log.calledOnceWith('lost')).to.be.true;
  });

  it('gets every level of ulog, and gives the console those under its level', () => {
    const native = window.console;
    window.log = { level: 2 };
    setup();
    expect(window.log.level).to.equal('trace');
    const sink = window.log.con();
    expect(Object.keys(sink)).to.deep.equal(['error', 'warn', 'info', 'log', 'debug', 'trace']);

    sink.warn('w');
    sink.info('i');
    sink.trace('t');
    expect(rows()).to.deep.equal([
      ['warning', 'warning', 'w'],
      ['info', 'info', 'i'],
      ['debug', 'debug', 't'],
    ]);
    expect(native.warn.calledOnceWith('w')).to.be.true;
    expect(native.info.called).to.be.false;
  });

  it('gives the console the debug level when asked for debug logs', () => {
    const native = window.console;
    window.log = { level: 2 };
    localStorage.debug = 'map';
    setup();
    window.log.con().debug('d');
    window.log.con().trace('t');
    expect(native.debug.calledOnceWith('d')).to.be.true;
    expect(native.log.called).to.be.false;
  });

  describe('filters', () => {
    const buttons = () => [...document.querySelectorAll('#chatdebug .debug-filters button')];
    const container = () => document.getElementById('chatdebug');

    it('hides the debug rows at first, and remembers the levels hidden', () => {
      setup();
      window.plugin.debug.console.log('x');
      expect(container().firstElementChild.className).to.equal('debug-filters');
      expect(buttons().map((button) => [button.className, button.textContent, button.dataset.popover, button.type])).to.deep.equal([
        ['error', 'errors', 'Toggle errors', 'button'],
        ['warning', 'warnings', 'Toggle warnings', 'button'],
        ['info', 'info', 'Toggle info', 'button'],
        ['log', 'logs', 'Toggle logs', 'button'],
        ['debug off', 'debug', 'Toggle debug', 'button'],
      ]);
      expect(container().className).to.equal('hide-debug');

      buttons()[1].click();
      buttons()[4].click();
      expect(container().className).to.equal('hide-warning');
      expect(buttons()[1].className).to.equal('warning off');
      expect(localStorage.getItem('plugin-debug-console-hidden')).to.equal('["warning"]');
    });

    it('reads the levels hidden, and shows them all when it cannot read them', () => {
      localStorage.setItem('plugin-debug-console-hidden', '["error","info"]');
      setup();
      window.plugin.debug.console.log('x');
      expect(container().className).to.equal('hide-error hide-info');

      document.body.innerHTML = '<div id="chatdebug"><table></table></div>';
      localStorage.setItem('plugin-debug-console-hidden', 'not json');
      ({ setup } = load());
      setup();
      window.plugin.debug.console.log('x');
      expect(container().className).to.equal('');
    });
  });

  it('keeps the old API', () => {
    setup();
    const debug = window.plugin.debug;
    expect(window.debug.console.log).to.equal(debug.console.log);
    window.debug.console.renderLine('old', 'info');
    expect(rows()).to.deep.equal([['info', 'info', 'old']]);
    window.debug.console.show();
    expect(IITC.chat.show.calledOnceWith('debug')).to.be.true;
    expect(window.debug.printStackTrace()).to.match(/^Error: dummy/);
  });
});
