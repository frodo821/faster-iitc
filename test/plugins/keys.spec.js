import { existsSync, readFileSync } from 'node:fs';
import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { transform } from 'esbuild';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
// setup is not on window: the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/keys.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const { setup } = new Function(`${code}\nreturn { setup };`)();

const keys = window.plugin.keys;

describe('keys', () => {
  let replaced;
  let hooks;
  let clock;

  beforeEach(() => {
    replaced = {
      addHook: window.addHook,
      runHooks: window.runHooks,
      selectedPortal: window.selectedPortal,
      sync: window.plugin.sync,
      list: window.plugin.portalslist,
    };
    hooks = {};
    window.addHook = (event, callback) => (hooks[event] = callback);
    window.runHooks = sinon.spy();
    window.selectedPortal = 'sel';
    delete window.plugin.sync;
    delete window.plugin.portalslist;
    Object.assign(keys, { keys: {}, updateQueue: {}, updatingQueue: {}, enableSync: false });
    localStorage.clear();
    document.body.innerHTML = '<div id="portaldetails"><div class="imgpreview"></div><div id="after"></div></div>';
    clock = sinon.useFakeTimers();
  });

  afterEach(() => {
    clock.restore();
    Object.assign(window, { addHook: replaced.addHook, runHooks: replaced.runHooks, selectedPortal: replaced.selectedPortal });
    for (const [name, value] of [
      ['sync', replaced.sync],
      ['portalslist', replaced.list],
    ]) {
      if (value) window.plugin[name] = value;
      else delete window.plugin[name];
    }
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  describe('stored keys', () => {
    it('reads the keys and the queue of updates', () => {
      localStorage.setItem('plugin-keys-data', '{"a":2,"b":1}');
      localStorage.setItem('plugin-keys-data-queue', '{"a":2,"c":null}');
      setup();
      expect(keys.keys).to.deep.equal({ a: 2, b: 1 });
      expect(keys.updateQueue).to.deep.equal({ a: 2, c: null });
      expect(localStorage.getItem('plugin-keys-data')).to.equal('{"a":2,"b":1}');
    });

    it('moves the keys up from the format of older versions', () => {
      localStorage.setItem('plugin-keys-data', '{"keys":{"a":3}}');
      setup();
      expect(keys.keys).to.deep.equal({ a: 3 });
      expect(localStorage.getItem('plugin-keys-data')).to.equal('{"a":3}');
    });

    it('stores a field, and removes it when empty', () => {
      keys.keys = { a: 1 };
      keys.storeLocal(keys.KEY);
      expect(localStorage.getItem('plugin-keys-data')).to.equal('{"a":1}');
      keys.keys = null;
      keys.storeLocal(keys.KEY);
      expect(localStorage.getItem('plugin-keys-data')).to.be.null;

      localStorage.setItem('x', '[1,2]');
      keys.loadLocal({ key: 'x', field: 'loaded', convertFunc: (list) => list.length });
      expect(keys.loaded).to.equal(2);
      keys.loadLocal({ key: 'missing', field: 'loaded' });
      expect(keys.loaded).to.equal(2);
      delete keys.loaded;
    });

    it('counts the keys of a portal, and stores them with the update to sync', () => {
      setup();
      keys.addKey(1);
      keys.addKey(2, 'other');
      expect(keys.keys).to.deep.equal({ sel: 1, other: 2 });
      expect(localStorage.getItem('plugin-keys-data')).to.equal('{"sel":1,"other":2}');
      expect(localStorage.getItem('plugin-keys-data-queue')).to.equal('{"sel":1,"other":2}');
      expect(window.runHooks.args).to.deep.equal([
        ['pluginKeysUpdateKey', { guid: 'sel', count: 1 }],
        ['pluginKeysUpdateKey', { guid: 'other', count: 2 }],
      ]);

      keys.addKey(-5);
      expect(keys.keys).to.deep.equal({ other: 2 });
      expect(localStorage.getItem('plugin-keys-data-queue')).to.equal('{"sel":null,"other":2}');
      // no key of a portal is still a change from none known
      keys.addKey(-1);
      expect(window.runHooks.callCount).to.equal(4);
      expect(window.runHooks.lastCall.args).to.deep.equal(['pluginKeysUpdateKey', { guid: 'sel', count: 0 }]);
    });
  });

  describe('sidebar', () => {
    let storage;
    beforeEach(() => {
      // Node 25 and later have Storage built in: hide it, as in a browser without it
      storage = Object.getOwnPropertyDescriptor(globalThis, 'Storage');
      delete globalThis.Storage;
    });

    afterEach(() => {
      delete globalThis.Storage;
      if (storage) Object.defineProperty(globalThis, 'Storage', storage);
    });

    it('says when there is no local storage', () => {
      setup();
      keys.addToSidebar();
      expect(document.querySelector('.imgpreview').nextElementSibling.outerHTML).to.equal(
        '<div id="keys-content-outer" data-popover="Your browser do not support localStorage">Plugin Keys disabled</div>'
      );
    });

    it('shows the count of the portal after its image, with buttons to change it', () => {
      globalThis.Storage = document.defaultView.Storage;
      setup();
      keys.keys = { sel: 4 };
      keys.addToSidebar();
      const outer = document.querySelector('.imgpreview').nextElementSibling;
      expect(outer.id).to.equal('keys-content-outer');
      expect(outer.nextElementSibling.id).to.equal('after');
      expect(document.getElementById('keys-count').innerHTML).to.equal('4');
      expect(document.getElementById('keys-add').getAttribute('onclick')).to.equal('window.plugin.keys.addKey(1);');

      keys.addKey(1);
      expect(document.getElementById('keys-count').innerHTML).to.equal('5');
      keys.addKey(-5);
      expect(document.getElementById('keys-count').innerHTML).to.equal('0');
    });

    it('adds its style', () => {
      setup();
      expect(document.head.querySelector('style').type).to.equal('text/css');
    });
  });

  describe('sync', () => {
    let sync;

    beforeEach(() => {
      sync = { registerMapForSync: sinon.spy(), updateMap: sinon.spy() };
    });

    it('registers with sync, also when sync comes later', () => {
      setup();
      expect(hooks.pluginSyncReady).to.equal(keys.registerFieldForSyncing);
      window.plugin.sync = sync;
      hooks.pluginSyncReady();
      expect(sync.registerMapForSync.calledOnceWith('keys', 'keys', keys.syncCallback, keys.syncInitialed)).to.be.true;
    });

    it('uploads the queued updates a while after the last one', () => {
      window.plugin.sync = sync;
      localStorage.setItem('plugin-keys-data-queue', '{"a":1}');
      setup();
      keys.syncInitialed('keys', 'other');
      expect(keys.enableSync).to.be.false;
      keys.syncInitialed('keys', 'keys');
      keys.addKey(1);
      clock.tick(4999);
      keys.addKey(1);
      clock.tick(4999);
      expect(sync.updateMap.called).to.be.false;
      clock.tick(1);
      expect(sync.updateMap.calledOnceWith('keys', 'keys', ['a', 'sel'])).to.be.true;
      expect(keys.updatingQueue).to.deep.equal({ a: 1, sel: 2 });
      expect(keys.updateQueue).to.deep.equal({});
      expect(localStorage.getItem('plugin-keys-data-updating-queue')).to.equal('{"a":1,"sel":2}');
      expect(localStorage.getItem('plugin-keys-data-queue')).to.equal('{}');
    });

    it('takes the updates pushed and received', () => {
      setup();
      keys.updatingQueue = { a: 1 };
      keys.updateQueue = { b: 2 };
      keys.keys = { a: 1, b: 3 };

      keys.syncCallback('keys', 'other', { isLocal: true, property: 'a' });
      expect(keys.updatingQueue).to.deep.equal({ a: 1 });

      keys.syncCallback('keys', 'keys', { isLocal: true, property: 'a' });
      expect(keys.updatingQueue).to.deep.equal({});
      expect(localStorage.getItem('plugin-keys-data')).to.equal('{"a":1,"b":3}');

      keys.syncCallback('keys', 'keys', { isLocal: false, property: 'b' });
      expect(keys.updateQueue).to.deep.equal({});
      expect(localStorage.getItem('plugin-keys-data-queue')).to.equal('{}');
      expect(window.runHooks.calledOnceWith('pluginKeysUpdateKey', { guid: 'b', count: 3 })).to.be.true;

      keys.syncCallback('keys', 'keys', null, true);
      expect(window.runHooks.lastCall.args).to.deep.equal(['pluginKeysRefreshAll']);
    });
  });

  describe('portals list', () => {
    it('adds a column of keys with buttons, kept up to date', () => {
      window.plugin.portalslist = { fields: [] };
      window.runHooks = (event, data) => hooks[event] && hooks[event](data);
      setup();
      keys.keys = { a: 2 };
      const field = window.plugin.portalslist.fields[0];
      expect(field.title).to.equal('Keys');
      expect(field.value({ options: { guid: 'a' } })).to.equal('a');
      expect(field.sort('a', 'b')).to.equal(2);

      const cell = document.createElement('td');
      document.body.append(cell);
      field.format(cell, {}, 'a');
      expect(cell.outerHTML).to.equal(
        '<td class="alignR portal-list-keys ui-dialog-buttonset"><span class="value" data-list-keycount="a">2</span>' +
          '<button class="plus">+</button><button class="minus">-</button></td>'
      );
      cell.querySelector('.plus').click();
      expect(keys.keys.a).to.equal(3);
      expect(cell.querySelector('.value').textContent).to.equal('3');
      cell.querySelector('.minus').click();
      expect(cell.querySelector('.value').textContent).to.equal('2');

      // a count removed elsewhere leaves the cell as it is, until all are refreshed
      hooks.pluginKeysUpdateKey({ guid: 'a', count: undefined });
      expect(cell.querySelector('.value').textContent).to.equal('2');
      keys.keys = {};
      hooks.pluginKeysRefreshAll();
      expect(cell.querySelector('.value').textContent).to.equal('0');
    });
  });
});
