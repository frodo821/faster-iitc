import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the options API: what plugins call on IITC.options, the hooks it runs and their payloads, the form
 * values take in localStorage, the blocks a page may declare, and the toolbox shortcuts and window it opens.
 * Baseline: upstream (see ./deviations.js).
 */

let options;
let realHooks;

before(async () => {
  await import('../../core/code/hooks.js');
  // other specs replace these with spies; the real ones are put back for the duration of each test
  realHooks = { runHooks: window.runHooks, addHook: window.addHook, removeHook: window.removeHook };
  await import('../../core/code/utils.js');
  await import('../../core/code/options.js');
  await import('../../core/code/options_general.js');
  await import('../../core/code/options_render.js');
  await import('../../core/code/options_window.js');
  await import('../../core/code/options_sync.js');
  options = IITC.options;
});

// every test declares its own page, so declarations never collide
let pageCount = 0;
const pageId = () => `boundary-options-${++pageCount}`;

describe('boundary: IITC.options', () => {
  let replaced;
  let hooked;

  const onHook = (event) => {
    const handler = sinon.spy();
    window.addHook(event, handler);
    hooked.push([event, handler]);
    return handler;
  };

  beforeEach(() => {
    localStorage.clear();
    replaced = { runHooks: window.runHooks, addHook: window.addHook, removeHook: window.removeHook };
    Object.assign(window, realHooks);
    hooked = [];
  });

  afterEach(() => {
    hooked.forEach(([event, handler]) => window.removeHook(event, handler));
    Object.assign(window, replaced);
    sinon.restore();
  });

  it('offers its functions as arrows of the same arity', () => {
    const arity = { register: 2, extend: 3, get: 2, set: 3, reset: 2, exportValues: 1, importValues: 2, check: 2, open: 1, refresh: 1 };
    for (const [name, length] of Object.entries(arity)) {
      expect(options[name], name).to.be.a('function');
      expect(options[name].length, name).to.equal(length);
      // arrows have no prototype
      expect(options[name].prototype, name).to.be.undefined;
    }
  });

  describe('values', () => {
    it('reads the default while nothing is stored, and stores other values as JSON under iitc-option:<key>', () => {
      const id = pageId();
      options.register(id, {
        title: 'Page',
        blocks: [
          { type: 'number', key: 'radius', default: 40 },
          { type: 'select', key: 'style', choices: ['a', { value: 'b', label: 'B' }], default: 'a' },
        ],
      });
      expect(options.get(`${id}.radius`)).to.equal(40);
      expect(options.set(`${id}.radius`, 50)).to.be.true;
      expect(localStorage.getItem(`iitc-option:${id}.radius`)).to.equal('50');
      expect(options.set(`${id}.style`, 'b')).to.be.true;
      expect(localStorage.getItem(`iitc-option:${id}.style`)).to.equal('"b"');
      expect(options.get(`${id}.style`)).to.equal('b');
    });

    it('keeps no value equal to the default, and reset removes the stored value', () => {
      const id = pageId();
      options.register(id, { title: 'Page', blocks: [{ type: 'string', key: 'name', default: 'x' }] });
      options.set(`${id}.name`, 'y');
      options.set(`${id}.name`, 'x');
      expect(localStorage.getItem(`iitc-option:${id}.name`)).to.be.null;
      options.set(`${id}.name`, 'y');
      expect(options.reset(`${id}.name`)).to.be.true;
      expect(localStorage.getItem(`iitc-option:${id}.name`)).to.be.null;
      expect(options.get(`${id}.name`)).to.equal('x');
    });

    it('rejects values the declaration does not allow, and tells why with check', () => {
      const id = pageId();
      options.register(id, {
        title: 'Page',
        blocks: [
          { type: 'number', key: 'n', min: 0, max: 10, step: 2 },
          { type: 'color', key: 'c' },
          { type: 'string', key: 's', validate: (value) => value !== 'bad' || 'not this one' },
        ],
      });
      expect(options.set(`${id}.n`, 11)).to.be.false;
      expect(options.set(`${id}.n`, 3)).to.be.false;
      expect(options.set(`${id}.n`, 4)).to.be.true;
      expect(options.set(`${id}.c`, 'red')).to.be.false;
      expect(options.check(`${id}.c`, '#a24ac3')).to.equal(true);
      expect(options.check(`${id}.s`, 'bad')).to.equal('not this one');
      expect(options.check(`${id}.n`, 'x')).to.be.a('string');
    });

    it('reads a stored value the declaration rejects as the default', () => {
      const id = pageId();
      options.register(id, { title: 'Page', blocks: [{ type: 'boolean', key: 'flag', default: true }] });
      localStorage.setItem(`iitc-option:${id}.flag`, '"yes"');
      expect(options.get(`${id}.flag`)).to.equal(true);
      localStorage.setItem(`iitc-option:${id}.flag`, 'false');
      expect(options.get(`${id}.flag`)).to.equal(false);
    });

    it('keeps undeclared keys as they are, and gives the fallback while nothing is stored', () => {
      expect(options.get('boundary-free.state', 7)).to.equal(7);
      expect(options.set('boundary-free.state', { a: [1] })).to.be.true;
      expect(localStorage.getItem('iitc-option:boundary-free.state')).to.equal('{"a":[1]}');
      expect(options.get('boundary-free.state', 7)).to.deep.equal({ a: [1] });
      expect(options.set('boundary-free.state', undefined)).to.be.true;
      expect(localStorage.getItem('iitc-option:boundary-free.state')).to.be.null;
    });

    it('holds a map of item id to value for the fields of a repeat', () => {
      const id = pageId();
      options.register(id, {
        title: 'Page',
        blocks: [
          {
            type: 'repeat',
            over: () => [
              { id: 'E', title: 'Enl' },
              { id: 'R', title: 'Res' },
            ],
            blocks: [{ type: 'color', key: 'color', default: (item) => (item.id === 'E' ? '#00ff00' : '#0000ff') }],
          },
        ],
      });
      expect(options.get(`${id}.color`)).to.deep.equal({ E: '#00ff00', R: '#0000ff' });
      expect(options.set(`${id}.color`, { E: '#00ff00', R: '#ff0000' })).to.be.true;
      // only the entries that differ from the default of their item are stored
      expect(JSON.parse(localStorage.getItem(`iitc-option:${id}.color`))).to.deep.equal({ R: '#ff0000' });
      expect(options.get(`${id}.color`)).to.deep.equal({ E: '#00ff00', R: '#ff0000' });
    });
  });

  describe('declarations', () => {
    it('accepts every block type without a warning', () => {
      const warn = sinon.spy(globalThis.log, 'warn');
      const id = pageId();
      const ok = options.register(id, {
        title: 'Page',
        blocks: [
          { type: 'boolean', key: 'b' },
          { type: 'number', key: 'n' },
          { type: 'string', key: 's' },
          { type: 'select', key: 'sel', choices: ['x'] },
          { type: 'color', key: 'c', alpha: true },
          { type: 'action', title: 'Act', action: () => {} },
          { type: 'export', title: 'Out', data: () => '' },
          { type: 'import', title: 'In', onData: () => {} },
          { type: 'heading', title: 'H' },
          { type: 'text', text: 'T' },
          { type: 'link', title: 'L', url: 'https://example.com' },
          { type: 'list', items: [{ title: 'i' }] },
          { type: 'notice', text: 'N', level: 'warning' },
          { type: 'repeat', over: () => [], blocks: [{ type: 'choice', action: () => {} }] },
        ],
      });
      expect(ok).to.be.true;
      expect(warn.called).to.be.false;
    });

    it('refuses a page without an id or blocks', () => {
      expect(options.register('', { blocks: [] })).to.be.false;
      expect(options.register(pageId(), {})).to.be.false;
    });

    it('declares options under the namespace when one is given', () => {
      const id = pageId();
      options.register(id, { title: 'Page', namespace: `${id}-ns`, blocks: [{ type: 'number', key: 'n', default: 3 }] });
      expect(options.get(`${id}-ns.n`)).to.equal(3);
    });

    it('announces a page with optionsPageRegistered, and a section added with extend', () => {
      const registered = onHook('optionsPageRegistered');
      const id = pageId();
      options.register(id, {
        title: 'Page',
        blocks: [
          { type: 'boolean', key: 'flag' },
          { type: 'text', text: 'T' },
        ],
      });
      expect(registered.lastCall.args[0]).to.deep.equal({ pageId: id, keys: [`${id}.flag`] });

      expect(options.extend(id, `${id}-ext`, { title: 'More', blocks: [{ type: 'number', key: 'n', default: 1 }] })).to.be.true;
      expect(registered.lastCall.args[0]).to.deep.equal({ pageId: id, extensionId: `${id}-ext`, keys: [`${id}-ext.n`] });
      expect(options.get(`${id}-ext.n`)).to.equal(1);
    });
  });

  describe('changes', () => {
    it('runs optionChanged, then onChange, with the value, the old value and the source', () => {
      const calls = [];
      window.addHook('optionChanged', (event) => {
        calls.push(['hook', event]);
      });
      hooked.push(['optionChanged', window._hooks.optionChanged.at(-1)]);
      const id = pageId();
      options.register(id, {
        title: 'Page',
        blocks: [{ type: 'number', key: 'n', default: 1, onChange: (...args) => calls.push(['onChange', args]) }],
      });

      options.set(`${id}.n`, 2);
      options.set(`${id}.n`, 3, { source: 'remote' });
      options.reset(`${id}.n`);
      expect(calls).to.deep.equal([
        ['hook', { key: `${id}.n`, value: 2, oldValue: 1, source: 'local' }],
        ['onChange', [2, 1, 'local']],
        ['hook', { key: `${id}.n`, value: 3, oldValue: 2, source: 'remote' }],
        ['onChange', [3, 2, 'remote']],
        ['hook', { key: `${id}.n`, value: 1, oldValue: 3, source: 'local' }],
        ['onChange', [1, 3, 'local']],
      ]);
    });

    it('announces nothing when the value stays the same', () => {
      const changed = onHook('optionChanged');
      const id = pageId();
      options.register(id, { title: 'Page', blocks: [{ type: 'number', key: 'n', default: 1 }] });
      options.set(`${id}.n`, 1);
      options.reset(`${id}.n`);
      expect(changed.called).to.be.false;
    });

    it('keeps options of this device from remote values', () => {
      const id = pageId();
      options.register(id, { title: 'Page', blocks: [{ type: 'string', key: 'here', sync: false }] });
      expect(options.set(`${id}.here`, 'x', { source: 'remote' })).to.be.false;
      expect(options.set(`${id}.here`, 'x')).to.be.true;
      expect(options.reset(`${id}.here`, { source: 'remote' })).to.be.false;
    });
  });

  describe('export and import', () => {
    it('exports the stored values of declared options by key, and imports them back', () => {
      const id = pageId();
      options.register(id, {
        title: 'Page',
        blocks: [
          { type: 'number', key: 'a', default: 1 },
          { type: 'number', key: 'b', default: 1 },
          { type: 'string', key: 'here', sync: false },
        ],
      });
      options.set(`${id}.a`, 5);
      options.set(`${id}.here`, 'x');
      const values = options.exportValues();
      expect(values).to.include({ [`${id}.a`]: 5, [`${id}.here`]: 'x' });
      expect(values).to.not.have.property(`${id}.b`);
      expect(options.exportValues({ sync: true })).to.not.have.property(`${id}.here`);

      localStorage.clear();
      const result = options.importValues({ [`${id}.a`]: 5, [`${id}.b`]: 'no', 'boundary-undeclared.key': 1 });
      expect(result).to.deep.equal({ applied: [`${id}.a`], rejected: [`${id}.b`], skipped: ['boundary-undeclared.key'] });
      expect(options.get(`${id}.a`)).to.equal(5);
    });
  });

  describe('general page', () => {
    it('declares the iitc page and its options', () => {
      expect(options._pages.iitc).to.include({ title: 'General', namespace: 'iitc' });
      expect(options.get('iitc.passcodeFormat')).to.equal('long');
      expect(options.get('iitc.toolboxShortcuts')).to.equal(true);
      expect(options.get('iitc.syncOptions')).to.equal(true);
    });
  });

  describe('page drawing', () => {
    let container;
    beforeEach(() => {
      container = document.createElement('div');
      document.body.append(container);
    });
    afterEach(() => container.remove());

    it('draws a field per option, which stores what the user enters', () => {
      const id = pageId();
      options.register(id, { title: 'Page', blocks: [{ type: 'boolean', key: 'flag', title: 'Flag' }] });
      expect(options._renderPage(id, container)).to.be.true;
      const row = container.querySelector(`.iitc-options-row[data-key="${id}.flag"]`);
      expect(row).to.exist;
      const input = row.querySelector('input[type="checkbox"]');
      input.checked = true;
      input.dispatchEvent(new document.defaultView.Event('change'));
      expect(options.get(`${id}.flag`)).to.equal(true);
    });
  });

  describe('sync', () => {
    let saved;
    let file;
    let sync;
    beforeEach(() => {
      saved = { plugin: window.plugin, iitcLoaded: window.iitcLoaded };
      file = {};
      sync = {
        registerMapForSync: sinon.spy(),
        isInitialized: () => true,
        getFileMap: () => file,
        updateMap: sinon.spy(),
      };
      window.plugin = { ...window.plugin, sync };
      window.iitcLoaded = true;
      const syncPlugin = IITC.options._sync.syncPlugin;
      syncPlugin.started = false;
      syncPlugin.store.options = {};
    });
    afterEach(async () => {
      await new Promise((resolve) => setTimeout(resolve));
      IITC.options._sync.syncPlugin.started = false;
      Object.assign(window, saved);
    });

    it('shares synced options in the file iitc[options] of the Sync plugin, as timed records', async () => {
      const id = pageId();
      options.register(id, {
        title: 'Page',
        blocks: [
          { type: 'number', key: 'a', default: 1 },
          { type: 'number', key: 'here', default: 1, sync: false },
        ],
      });
      options.set(`${id}.a`, 5);
      options.set(`${id}.here`, 5);
      const times = JSON.parse(localStorage.getItem('iitc-options-sync-times'));
      expect(times[`${id}.a`]).to.be.closeTo(Date.now(), 1000);
      expect(times).to.not.have.property(`${id}.here`);

      window.runHooks('iitcLoaded');
      expect(sync.registerMapForSync.calledOnce).to.be.true;
      const [plugin, field, callback, init, opts] = sync.registerMapForSync.firstCall.args;
      expect([plugin, field, callback]).to.deep.equal(['iitc', 'options', null]);
      expect(init).to.be.a('function');
      expect(opts.holder.options[`${id}.a`]).to.deep.equal({ value: 5, updated: times[`${id}.a`] });
      expect(opts.holder.options).to.not.have.property(`${id}.here`);

      options.reset(`${id}.a`);
      await Promise.resolve();
      expect(sync.updateMap.calledWith('iitc', 'options', [`${id}.a`])).to.be.true;
      expect(opts.holder.options[`${id}.a`]).to.include({ deleted: true });
    });

    it('applies a newer record of the file as a remote change', () => {
      const id = pageId();
      options.register(id, { title: 'Page', blocks: [{ type: 'number', key: 'a', default: 1 }] });
      const changed = onHook('optionChanged');
      window.runHooks('iitcLoaded');
      file[`${id}.a`] = { value: 7, updated: Date.now() };
      sync.registerMapForSync.firstCall.args[3]();
      expect(options.get(`${id}.a`)).to.equal(7);
      expect(changed.lastCall.args[0]).to.deep.include({ key: `${id}.a`, value: 7, source: 'remote' });
    });
  });

  describe('window and shortcuts', () => {
    let saved;
    beforeEach(() => {
      saved = { toolbox: IITC.toolbox, dialog: window.dialog, useAppPanes: window.useAppPanes };
      const buttons = {};
      IITC.toolbox = {
        buttons,
        addButton: (button) => {
          buttons[button.id] = button;
        },
        removeButton: (id) => delete buttons[id],
      };
      window.useAppPanes = () => false;
    });
    afterEach(() => {
      const view = options._view;
      view.root?.remove();
      view.root = null;
      view.dialog = null;
      Object.assign(window, { dialog: saved.dialog, useAppPanes: saved.useAppPanes });
      IITC.toolbox = saved.toolbox;
    });

    it('adds the toolbox button of a page that asks for a shortcut, as options-shortcut-<pageId>', () => {
      const id = pageId();
      options.register(id, { title: 'Shortcut page', shortcut: true, blocks: [] });
      const button = IITC.toolbox.buttons[`options-shortcut-${id}`];
      expect(button).to.include({ label: 'Shortcut page' });
      expect(button.action).to.be.a('function');
    });

    it('opens a registered page in a dialog, and refuses an unknown one', () => {
      const dialog = sinon.spy((opts) => {
        document.body.append(opts.html);
        return { dialog: () => {} };
      });
      window.dialog = dialog;
      expect(options.open('boundary-no-such-page')).to.be.false;
      const id = pageId();
      options.register(id, { title: 'Opened', blocks: [{ type: 'text', text: 'Hello' }] });
      expect(options.open(id)).to.be.true;
      expect(dialog.calledOnce).to.be.true;
      expect(dialog.firstCall.args[0]).to.include({ id: 'iitc-options', title: 'Options' });
      expect(dialog.firstCall.args[0].html.querySelector('.iitc-options-page-heading').textContent).to.equal('Opened');
    });
  });
});

after(() => {
  // the pages of this spec leave the process shared with the other specs
  const ours = (id) => id.startsWith('boundary-options-');
  for (const id of Object.keys(IITC.options._pages)) if (ours(id)) delete IITC.options._pages[id];
  for (const id of Object.keys(IITC.options._extensions)) if (ours(id)) delete IITC.options._extensions[id];
  for (const [key, def] of Object.entries(IITC.options._definitions)) if (ours(def.pageId)) delete IITC.options._definitions[key];
});
