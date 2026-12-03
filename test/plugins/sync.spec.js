import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { pluginSource } from './_source.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../core/code/options.js');
await import('../../plugins/sync.js');

const sync = window.plugin.sync;
const source = await pluginSource('sync');
const OWN_UUID = 'this-client';

describe('sync of a registered map', () => {
  let file;
  let saved;

  // registers a map, with the Drive file replaced by `file`: undefined while it does not exist yet
  const register = (pluginName, fieldName, mapOptions) => {
    sync.registerMapForSync(pluginName, fieldName, null, null, mapOptions);
    const registered = sync.registeredPluginsFields.get(pluginName, fieldName);
    registered.dataStorage = {
      saveFile: (data) => {
        saved = structuredClone(data);
        file = structuredClone(data);
      },
      readFile: (initializeFile, onFileLoaded) => (file === undefined ? initializeFile() : onFileLoaded(structuredClone(file))),
    };
    return registered;
  };

  beforeEach(() => {
    // the timers of later loads never run
    sinon.useFakeTimers();
    file = undefined;
    saved = undefined;
    sync.uuid = OWN_UUID;
    sync.logger = { log() {} };
    const maps = {};
    sync.registeredPluginsFields = {
      pluginsfields: maps,
      waitingInitialize: {},
      add: (registered) => {
        maps[registered.pluginName] = { ...maps[registered.pluginName], [registered.fieldName]: registered };
      },
      get: (pluginName, fieldName) => maps[pluginName]?.[fieldName],
    };
    delete window.plugin['test-sync'];
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('holder', () => {
    it('keeps the map in plugin[pluginName] by default', () => {
      window.plugin['test-sync'] = { data: { a: 1 } };
      const registered = register('test-sync', 'data');

      registered.loadDocument();

      expect(saved.map).to.deep.equal({ a: 1 });
    });

    it('reads plugin[pluginName] anew when the plugin replaces it after registering', () => {
      window.plugin['test-sync'] = { data: {} };
      file = { map: {}, 'last-update-uuid': OWN_UUID };
      register('test-sync', 'data').loadDocument();

      window.plugin['test-sync'] = { data: { a: 1 } };
      sync.updateMap('test-sync', 'data', ['a']);

      expect(saved.map).to.deep.equal({ a: 1 });
    });

    it('starts a new file with the map of the holder', () => {
      const holder = { data: { a: 1 } };
      const registered = register('test-sync', 'data', { holder });

      registered.loadDocument();

      expect(saved.map).to.deep.equal({ a: 1 });
    });

    it('sends updates from the holder', () => {
      const holder = { data: {} };
      file = { map: {}, 'last-update-uuid': OWN_UUID };
      const registered = register('test-sync', 'data', { holder });
      registered.loadDocument();

      holder.data.a = 2;
      sync.updateMap('test-sync', 'data', ['a']);

      expect(saved.map).to.deep.equal({ a: 2 });
    });

    it('replaces the map of the holder when another client wrote the file', () => {
      const holder = { data: { mine: 1 } };
      file = { map: { theirs: 2 }, 'last-update-uuid': 'other-client' };
      const registered = register('test-sync', 'data', { holder });

      registered.loadDocument();

      expect(holder.data).to.deep.equal({ theirs: 2 });
    });
  });

  describe('isInitialized', () => {
    it('is false for a map that is not registered or not loaded yet', () => {
      expect(sync.isInitialized('test-sync', 'data')).to.be.false;
      register('test-sync', 'data', { holder: { data: {} } });
      expect(sync.isInitialized('test-sync', 'data')).to.be.false;
    });

    it('is true once the file is loaded, and false again after a sign-out', () => {
      file = { map: {}, 'last-update-uuid': OWN_UUID };
      register('test-sync', 'data', { holder: { data: {} } }).loadDocument();
      expect(sync.isInitialized('test-sync', 'data')).to.be.true;

      sync.stopAllIntervals();
      expect(sync.isInitialized('test-sync', 'data')).to.be.false;
    });
  });

  describe('getFileMap', () => {
    it('is undefined until the file is loaded', () => {
      register('test-sync', 'data', { holder: { data: {} } });
      expect(sync.getFileMap('test-sync', 'data')).to.be.undefined;
    });

    it('returns the file when this client wrote it last, not the holder', () => {
      const holder = { data: { a: 'changed here' } };
      file = { map: { a: 'sent' }, 'last-update-uuid': OWN_UUID };

      register('test-sync', 'data', { holder }).loadDocument();

      expect(holder.data).to.deep.equal({ a: 'changed here' });
      expect(sync.getFileMap('test-sync', 'data')).to.deep.equal({ a: 'sent' });
    });

    it('shows what this client sent', () => {
      const holder = { data: {} };
      file = { map: {}, 'last-update-uuid': OWN_UUID };
      register('test-sync', 'data', { holder }).loadDocument();

      holder.data.a = 1;
      sync.updateMap('test-sync', 'data', ['a']);

      expect(sync.getFileMap('test-sync', 'data')).to.deep.equal({ a: 1 });
    });

    it('returns a copy', () => {
      file = { map: { a: { b: 1 } }, 'last-update-uuid': OWN_UUID };
      register('test-sync', 'data', { holder: { data: {} } }).loadDocument();

      sync.getFileMap('test-sync', 'data').a.b = 2;

      expect(sync.getFileMap('test-sync', 'data')).to.deep.equal({ a: { b: 1 } });
    });
  });

  it('starts over from an empty map when the file holds something else', () => {
    const holder = { data: {} };
    file = { map: null, 'last-update-uuid': OWN_UUID };
    register('test-sync', 'data', { holder }).loadDocument();

    holder.data.a = 1;
    sync.updateMap('test-sync', 'data', ['a']);

    expect(saved.map).to.deep.equal({ a: 1 });
  });

  describe('registration before setup', () => {
    let replacedSync;
    let replacedRunHooks;

    beforeEach(() => {
      replacedSync = window.plugin.sync;
      replacedRunHooks = window.runHooks;
      // setup announces pluginSyncReady; other plugins loaded in this process would register on it
      window.runHooks = () => true;
    });

    afterEach(() => {
      window.plugin.sync = replacedSync;
      window.runHooks = replacedRunHooks;
    });

    it('keeps the holder of a map registered before setup', () => {
      // a fresh copy of the plugin, whose setup has not run yet
      const setup = new Function(`${source}\nreturn setup;`)();
      const fresh = window.plugin.sync;
      const holder = { data: {} };
      fresh.registerMapForSync('test-sync', 'data', null, null, { holder });

      const added = [];
      fresh.Logger = function () {};
      fresh.loadUUID = () => {};
      fresh.setupCSS = () => {};
      fresh.registerOptions = () => {};
      fresh.Authorizer = function () {};
      fresh.RegisteredPluginsFields = function () {
        return { add: (registered) => added.push(registered) };
      };
      setup();

      expect(added).to.have.lengthOf(1);
      expect(added[0].getHolder()).to.equal(holder);
    });
  });

  describe('options page', () => {
    let page;
    let replaced;
    const block = (button) => page.blocks.find((candidate) => candidate.button === button);

    beforeEach(() => {
      replaced = { gapi: window.gapi };
      sinon.stub(IITC.options, 'register').returns(true);
      sync.authorizer = { isAuthed: () => false, isAuthorizing: () => false, authorize: sinon.spy() };
      sync.logger = new sync.Logger({});
      sync.registerOptions();
      [, page] = IITC.options.register.firstCall.args;
    });

    afterEach(() => {
      window.gapi = replaced.gapi;
    });

    it('says who is signed in', () => {
      expect(sync.accountText()).to.equal('Not signed in');
      sync.authorizer.isAuthorizing = () => true;
      expect(sync.accountText()).to.equal('Signing in…');

      sync.authorizer.isAuthed = () => true;
      window.gapi = {
        auth2: { getAuthInstance: () => ({ currentUser: { get: () => ({ getBasicProfile: () => ({ getEmail: () => 'agent@example.com' }) }) } }) },
      };
      expect(sync.accountText()).to.equal('Signed in as agent@example.com');
      window.gapi = undefined;
      expect(sync.accountText()).to.equal('Signed in');
    });

    it('offers signing in while signed out, and signing out while signed in', () => {
      expect(block('Sign in').visible()).to.be.true;
      expect(block('Sign out').visible()).to.be.false;
      block('Sign in').action();
      expect(sync.authorizer.authorize.calledOnce).to.be.true;

      sync.authorizer.isAuthorizing = () => true;
      expect(block('Sign in').enabled()).to.be.false;

      sync.authorizer.isAuthed = () => true;
      expect(block('Sign in').visible()).to.be.false;
      expect(block('Sign out').visible()).to.be.true;
    });

    it('lists the last status of each file, marking the failed ones', () => {
      sync.registeredPluginsFields.pluginsfields = {
        bookmarks: { bookmarks: { failed: true, getFileName: () => 'bookmarks[bookmarks]' } },
        drawTools: { itemMap: { failed: false, getFileName: () => 'drawTools[itemMap]' } },
      };
      sync.logger.logs = {
        'bookmarks[bookmarks]': { message: 'Could not create file', time: new Date(2026, 0, 1, 12, 0, 0) },
        'drawTools[itemMap]': { message: 'Data loaded', time: new Date(2026, 0, 1, 12, 0, 0) },
      };

      const items = sync.fileItems();

      expect(items.map((item) => [item.title, item.state])).to.deep.equal([
        ['bookmarks[bookmarks]', 'error'],
        ['drawTools[itemMap]', undefined],
      ]);
      expect(items[1].sub).to.match(/^Data loaded \(.+\)$/);
      expect(page.blocks.find((candidate) => candidate.text === 'Nothing synced yet').visible()).to.be.false;
    });

    it('has a toolbox shortcut that is red while signed out or after a failure', () => {
      expect(page.shortcut().class).to.equal('sync-show-dialog-error');

      sync.authorizer.isAuthed = () => true;
      sync.registeredPluginsFields.anyFail = false;
      expect(page.shortcut().class).to.equal('');

      sync.registeredPluginsFields.anyFail = true;
      expect(page.shortcut().class).to.equal('sync-show-dialog-error');
    });
  });
});

describe('sync parts', () => {
  afterEach(() => {
    sinon.restore();
    localStorage.clear();
  });

  describe('setup', () => {
    let replaced;

    beforeEach(() => {
      replaced = { sync: window.plugin.sync, runHooks: window.runHooks, gapi: window.gapi };
      document.head.innerHTML = '';
      window.runHooks = sinon.spy();
      sinon.stub(IITC.options, 'register').returns(true);
    });

    afterEach(() => {
      Object.assign(window, { runHooks: replaced.runHooks, gapi: replaced.gapi });
      window.plugin.sync = replaced.sync;
      document.head.innerHTML = '';
    });

    it('keeps a client id, adds its style, and announces itself', () => {
      const setup = new Function(`${source}\nreturn setup;`)();
      setup();
      const fresh = window.plugin.sync;

      expect(fresh.uuid).to.match(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(localStorage.getItem('plugin-sync-data-uuid')).to.equal(JSON.stringify(fresh.uuid));
      expect(document.head.querySelector('style').textContent).to.contain('.sync-show-dialog-error');
      expect(fresh.authorizer).to.be.instanceOf(fresh.Authorizer);
      expect(fresh.registeredPluginsFields).to.be.instanceOf(fresh.RegisteredPluginsFields);
      expect(window.runHooks.calledOnceWith('pluginSyncReady')).to.be.true;
      expect(setup.priority).to.equal('high');
    });

    it('keeps the client id it has', () => {
      localStorage.setItem('plugin-sync-data-uuid', '"stored-id"');
      new Function(`${source}\nreturn setup;`)()();
      expect(window.plugin.sync.uuid).to.equal('stored-id');
    });

    it('loads the Google API, then signs in through it', () => {
      new Function(`${source}\nreturn setup;`)()();
      window.gapi = { load: sinon.spy() };

      const script = document.head.querySelector('script[src^="https://apis.google.com/js/api.js"]');
      expect(script).to.exist;
      expect(window.gapi.load.called).to.be.false;
      script.dispatchEvent(new document.defaultView.Event('load'));

      expect(window.gapi.load.calledOnceWith('client:auth2', window.plugin.sync.authorizer.authorize)).to.be.true;
      expect(document.head.querySelector('script')).to.be.null;
    });
  });

  it('makes ids of version 4', () => {
    const ids = Array.from({ length: 50 }, () => sync.generateUUID());
    ids.forEach((id) => expect(id).to.match(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
    expect(new Set(ids).size).to.equal(50);

    const crypto = window.crypto;
    window.crypto = undefined;
    try {
      expect(sync.generateUUID()).to.match(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      window.crypto = crypto;
    }
  });

  it('stores and loads its fields as JSON, converted if asked', () => {
    const replaced = sync.uuid;
    try {
      sync.uuid = 'abc';
      sync.storeLocal(sync.KEY_UUID);
      expect(localStorage.getItem('plugin-sync-data-uuid')).to.equal('"abc"');

      sync.uuid = null;
      sync.storeLocal(sync.KEY_UUID);
      expect(localStorage.getItem('plugin-sync-data-uuid')).to.be.null;

      localStorage.setItem('plugin-sync-data-uuid', '"def"');
      sync.loadLocal({ ...sync.KEY_UUID, convertFunc: (id) => id.toUpperCase() });
      expect(sync.uuid).to.equal('DEF');

      sinon.stub(console, 'warn');
      localStorage.setItem('plugin-sync-data-uuid', 'not json');
      sync.loadLocal(sync.KEY_UUID);
      expect(sync.uuid).to.equal('DEF');
      expect(console.warn.calledTwice).to.be.true;
    } finally {
      sync.uuid = replaced;
    }
  });

  describe('Authorizer', () => {
    it('calls back each function added, without arguments', () => {
      const calls = [];
      const authorizer = new sync.Authorizer({ authCallback: () => calls.push('first') });
      authorizer.addAuthCallback(function (...args) {
        calls.push(['second', this, ...args]);
        return false;
      });
      authorizer.addAuthCallback(() => calls.push('third'));

      authorizer.authorizing = true;
      authorizer.authComplete();

      expect(authorizer.isAuthorizing()).to.be.false;
      expect(calls).to.deep.equal(['first', ['second', undefined], 'third']);
    });

    it('calls back a single function', () => {
      const callback = sinon.spy();
      new sync.Authorizer({ authCallback: callback }).authComplete();
      expect(callback.calledOnceWithExactly()).to.be.true;
    });

    it('signs in through Google, and asks the user when not signed in yet', async () => {
      const replacedGapi = window.gapi;
      const replacedLogger = sync.logger;
      const listen = sinon.spy();
      const signIn = sinon.spy();
      let signedIn = false;
      window.gapi = {
        client: { init: sinon.stub().resolves() },
        auth2: { getAuthInstance: () => ({ isSignedIn: { listen, get: () => signedIn }, signIn }) },
      };
      sync.logger = new sync.Logger({});
      try {
        const authorizer = new sync.Authorizer({ authCallback: [] });
        authorizer.authorize();
        expect(authorizer.isAuthorizing()).to.be.true;
        expect(window.gapi.client.init.firstCall.args[0]).to.deep.equal({
          apiKey: authorizer.API_KEY,
          discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/drive/v3/rest'],
          client_id: authorizer.CLIENT_ID,
          scope: 'https://www.googleapis.com/auth/drive.file',
        });
        await Promise.resolve();
        await Promise.resolve();

        expect(signIn.calledOnce).to.be.true;
        expect(authorizer.isAuthed()).to.be.false;
        expect(sync.logger.logs).to.deep.equal({});

        const callback = sinon.spy();
        authorizer.addAuthCallback(callback);
        listen.firstCall.args[0](true);
        expect(authorizer.isAuthed()).to.be.true;
        expect(callback.calledOnce).to.be.true;
      } finally {
        window.gapi = replacedGapi;
        sync.logger = replacedLogger;
      }
    });
  });

  describe('Logger', () => {
    it('keeps the last message of each file, and gives them all as HTML', () => {
      const update = sinon.spy();
      const logger = new sync.Logger({ logLimit: 10, logUpdateCallback: update });
      logger.log('a[b]', 'Loaded');
      logger.log('c[d]', 'Loaded');
      logger.log('all', 'Signed out');

      expect(Object.keys(logger.logs)).to.deep.equal(['a[b]', 'c[d]']);
      expect(logger.logs['c[d]'].message).to.equal('Signed out');
      const time = logger.logs['a[b]'].time.toLocaleTimeString();
      expect(update.lastCall.args[0]).to.equal(
        `<div class="sync-log-block"><p class="sync-log-file">a[b]:</p><p class="sync-log-message">Signed out (${time})</p></div>` +
          `<div class="sync-log-block"><p class="sync-log-file">c[d]:</p><p class="sync-log-message">Signed out (${time})</p></div>`
      );
      expect(update.callCount).to.equal(3);
    });
  });

  describe('DataManager', () => {
    let replaced;
    let drive;

    beforeEach(() => {
      replaced = { gapi: window.gapi, logger: sync.logger, parent: sync.parentFolderID, requested: sync.parentFolderIDrequested };
      sync.logger = new sync.Logger({});
      sync.parentFolderID = 'parent';
      sync.parentFolderIDrequested = false;
      drive = {
        list: sinon.stub(),
        create: sinon.stub(),
        get: sinon.stub(),
      };
      window.gapi = {
        client: {
          load: sinon.stub().resolves(),
          drive: { files: drive },
          request: sinon.stub().returns({ execute: sinon.spy() }),
        },
      };
    });

    afterEach(() => {
      window.gapi = replaced.gapi;
      sync.logger = replaced.logger;
      sync.parentFolderID = replaced.parent;
      sync.parentFolderIDrequested = replaced.requested;
    });

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('remembers the id of its file in localStorage', () => {
      localStorage.setItem('sync-file-p[f]', 'stored');
      const manager = new sync.DataManager({ fileName: 'p[f]', description: 'IITC plugin data for p[f]' });

      expect(manager.fileId).to.equal('stored');
      expect(sync.DataManager.prototype.instances['p[f]']).to.equal(manager);
      expect(manager.getSearchOption()).to.deep.equal({ q: 'name = "p[f]" and trashed = false and "parent" in parents' });

      manager.fileId = 'new';
      manager.saveFileId();
      expect(localStorage.getItem('sync-file-p[f]')).to.equal('new');
      manager.fileId = null;
      manager.saveFileId();
      expect(localStorage.getItem('sync-file-p[f]')).to.be.null;
    });

    it('finds its file, or creates it in the folder', async () => {
      const manager = new sync.DataManager({ fileName: 'p[f]', description: 'desc' });
      const assigned = sinon.spy();
      drive.list.returns({ execute: (callback) => callback({ result: { files: [] } }) });
      drive.create.resolves({ result: { id: 'created' } });

      manager.initialize(false, assigned, sinon.spy());
      await flush();

      expect(drive.list.firstCall.args[0]).to.deep.equal(manager.getSearchOption());
      expect(drive.create.firstCall.args[0]).to.deep.equal({ fields: 'id', resource: { name: 'p[f]', description: 'desc', parents: ['parent'] } });
      expect(assigned.calledOnceWith('created')).to.be.true;
      expect(localStorage.getItem('sync-file-p[f]')).to.equal('created');

      // known now
      manager.initialize(false, assigned, sinon.spy());
      expect(assigned.calledTwice).to.be.true;

      drive.list.returns({ execute: (callback) => callback({ result: { files: [{ id: 'found' }] } }) });
      manager.initialize(true, assigned, sinon.spy());
      await flush();
      expect(assigned.lastCall.args[0]).to.equal('found');
    });

    it('creates the folder first, once, and the file at the next try', async () => {
      sync.parentFolderID = null;
      drive.list.onFirstCall().resolves({ result: { files: [] } });
      drive.create.onFirstCall().resolves({ result: { id: 'folder' } });
      drive.list.onSecondCall().returns({ execute: (callback) => callback({ result: { files: [{ id: 'file' }] } }) });
      const assigned = sinon.spy();

      const manager = new sync.DataManager({ fileName: 'p[f]', description: 'desc' });
      manager.initialize(false, assigned, sinon.spy());
      // another file asks while the folder is being made
      new sync.DataManager({ fileName: 'p[g]', description: 'desc' }).initialize(false, assigned, sinon.spy());
      await flush();

      expect(drive.list.firstCall.args[0]).to.deep.equal({ q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false" });
      expect(drive.create.calledOnce).to.be.true;
      expect(drive.create.firstCall.args[0]).to.deep.equal({
        resource: { name: 'IITC-SYNC-DATA-V3', description: 'Store IITC sync data', mimeType: 'application/vnd.google-apps.folder' },
      });
      expect(sync.parentFolderID).to.equal('folder');
      expect(sync.parentFolderIDrequested).to.be.false;
      expect(assigned.called).to.be.false;

      manager.initialize(false, assigned, sinon.spy());
      await flush();
      expect(assigned.calledOnceWith('file')).to.be.true;
    });

    it('gives up after too many searches', () => {
      const manager = new sync.DataManager({ fileName: 'p[f]', description: 'desc' });
      manager.retryCount = 2;
      const failed = sinon.spy();
      manager.initialize(true, sinon.spy(), failed);
      expect(failed.calledOnce).to.be.true;
      expect(sync.logger.logs['p[f]'].message).to.equal('Too many file operation');
    });

    it('reads and writes its file as JSON', async () => {
      const manager = new sync.DataManager({ fileName: 'p[f]', description: 'desc' });
      manager.fileId = 'id';
      const loaded = sinon.spy();
      const initialize = sinon.spy();
      const failed = sinon.spy();

      drive.get.resolves({ result: { map: {} } });
      manager.readFile(initialize, loaded, failed);
      await flush();
      expect(drive.get.firstCall.args[0]).to.deep.equal({ fileId: 'id', alt: 'media' });
      expect(loaded.calledOnceWith({ map: {} })).to.be.true;

      drive.get.resolves({ result: false });
      manager.readFile(initialize, loaded, failed);
      await flush();
      expect(initialize.calledOnce).to.be.true;

      drive.get.rejects({ status: 404 });
      manager.readFile(initialize, loaded, failed);
      await flush();
      expect(failed.calledOnceWith({ status: 404 })).to.be.true;

      manager.saveFile({ map: { a: 1 }, 'last-update-uuid': 'me' });
      await flush();
      expect(window.gapi.client.request.firstCall.args[0]).to.deep.equal({
        path: '/upload/drive/v3/files/id',
        method: 'PATCH',
        params: { uploadType: 'media' },
        body: '{"map":{"a":1},"last-update-uuid":"me"}',
      });
    });
  });

  describe('RegisteredPluginsFields', () => {
    let authorizer;
    let fields;
    const map = (pluginName, fieldName, state = {}) => ({
      pluginName,
      fieldName,
      getFileName: () => `${pluginName}[${fieldName}]`,
      initialize: sinon.spy(),
      ...state,
    });

    beforeEach(() => {
      sinon.useFakeTimers();
      sinon.stub(sync, 'refreshPage');
      authorizer = { isAuthed: () => true, addAuthCallback: sinon.spy() };
      fields = new sync.RegisteredPluginsFields({ authorizer });
    });

    it('initializes the maps added once signed in, and again later until they are', () => {
      expect(authorizer.addAuthCallback.calledOnceWith(fields.initializeRegistered)).to.be.true;
      const a = map('p', 'a');
      fields.add(a);

      expect(fields.get('p', 'a')).to.equal(a);
      expect(fields.get('q', 'a')).to.be.undefined;
      expect(a.initialize.calledOnceWith(fields.cleanWaitingInitialize)).to.be.true;
      expect(fields.add(map('p', 'a'))).to.be.false;

      sinon.clock.tick(10000);
      expect(a.initialize.calledTwice).to.be.true;

      a.initialized = true;
      sinon.clock.tick(10000);
      expect(fields.waitingInitialize).to.deep.equal({});
      sinon.clock.tick(10000);
      expect(a.initialize.calledTwice).to.be.true;
    });

    it('notes a map that failed, and stops waiting for it', () => {
      fields.add(map('p', 'a', { failed: true }));
      expect(fields.anyFail).to.be.true;
      expect(fields.waitingInitialize).to.deep.equal({});
    });

    it('waits while signed out', () => {
      authorizer.isAuthed = () => false;
      const a = map('p', 'a');
      fields.add(a);
      expect(a.initialize.called).to.be.false;
      expect(Object.keys(fields.waitingInitialize)).to.deep.equal(['p[a]']);
    });
  });

  it('stops every map at a sign-out, to load again at the next sign-in', () => {
    const replaced = sync.registeredPluginsFields;
    const interval = setInterval(() => {}, 1000);
    const a = { intervalID: interval, initialized: true, failed: true, getFileName: () => 'p[a]' };
    sync.registeredPluginsFields = { pluginsfields: { p: { a } }, waitingInitialize: {}, anyFail: true };
    try {
      sync.stopAllIntervals();
      expect(a).to.deep.include({ intervalID: null, initialized: false, initializing: false, failed: false, forceFileSearch: true });
      expect(sync.registeredPluginsFields.waitingInitialize).to.deep.equal({ 'p[a]': a });
      expect(sync.registeredPluginsFields.anyFail).to.be.false;
    } finally {
      clearInterval(interval);
      sync.registeredPluginsFields = replaced;
    }
  });
});
