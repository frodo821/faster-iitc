import { describe, it, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { readFileSync } from 'node:fs';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../core/code/options.js');
await import('../../plugins/multi-projects-extension.js');

const mpe = window.plugin.mpe;
const options = IITC.options;

describe('multi-projects-extension options page', () => {
  let replaced;

  const page = () => options._pages[mpe.PAGE_ID];
  const block = (title, index = 0) => page().blocks.filter((candidate) => candidate.title === title)[index];

  const register = (namespace) =>
    mpe.setMultiProjects({
      namespace,
      title: `${namespace} title`,
      defaultKey: `key-${namespace}`,
      func_setKey: sinon.spy(),
      func_post: sinon.spy(),
    });

  after(() => {
    delete options._pages[mpe.PAGE_ID];
  });

  beforeEach(() => {
    localStorage.clear();
    replaced = { runHooks: window.runHooks, iitcLoaded: window.iitcLoaded, refresh: options.refresh, confirm: globalThis.confirm };
    window.runHooks = sinon.spy();
    window.iitcLoaded = true;
    options.refresh = sinon.spy();
    sinon.stub(console, 'log');
    mpe.obj.projects = {};
    mpe.isReady = true;
    mpe.storage.checkStorage();
    mpe.registerOptions();
  });

  afterEach(() => {
    Object.assign(window, { runHooks: replaced.runHooks, iitcLoaded: replaced.iitcLoaded });
    options.refresh = replaced.refresh;
    globalThis.confirm = replaced.confirm;
    sinon.restore();
  });

  it('tells that no plugin has projects until one registers', () => {
    expect(block(undefined).visible).to.be.true;

    register('bookmarks');

    expect(block(undefined).visible).to.be.false;
  });

  it('adds a section for each plugin in the order they register', () => {
    register('bookmarks');
    register('drawTools');

    const headings = page()
      .blocks.filter((candidate) => candidate.type === 'heading')
      .map((heading) => heading.title);
    expect(headings).to.deep.equal(['bookmarks title', 'drawTools title']);
  });

  describe('projects', () => {
    let projects;
    let promptText;

    const list = () => projects.over();
    const inner = (type) => projects.blocks.find((candidate) => candidate.type === type);

    beforeEach(() => {
      replaced.utils = IITC.utils;
      promptText = sinon.stub();
      IITC.utils = { promptText };
      localStorage.setItem('MPE_key-bookmarksParis___north', '{}');
      register('bookmarks');
      projects = page().blocks.find((candidate) => candidate.type === 'repeat');
    });

    afterEach(() => {
      IITC.utils = replaced.utils;
    });

    it('lists the projects of the plugin, the one in use chosen', () => {
      expect(list()).to.deep.equal([
        { id: 'key-bookmarks', title: 'Default project' },
        { id: 'MPE_key-bookmarksParis___north', title: 'Paris north' },
      ]);
      expect(list().map((project) => inner('choice').selected(project))).to.deep.equal([true, false]);
    });

    it('switches to the chosen project', () => {
      const [, paris] = list();

      inner('choice').action(paris);

      expect(inner('choice').selected(paris)).to.be.true;
      expect(mpe.obj.projects.bookmarks.func_setKey.calledWith(paris.id)).to.be.true;
      expect(options.refresh.calledWith(mpe.PAGE_ID)).to.be.true;
    });

    it('creates a project with the name entered, and switches to it', async () => {
      promptText.resolves('Rome');

      expect(await block('New project').action()).to.equal('Created "Rome"');

      expect(mpe.data.getProjects('bookmarks')).to.include('MPE_key-bookmarksRome');
      expect(mpe.data.getCurrKeyPj('bookmarks')).to.equal('MPE_key-bookmarksRome');
    });

    it('creates nothing when the name dialog is closed', async () => {
      promptText.resolves(undefined);

      expect(await block('New project').action()).to.be.undefined;

      expect(mpe.data.getProjects('bookmarks')).to.have.length(1);
    });

    it('lets the name dialog refuse an empty, an invalid or an existing name', async () => {
      promptText.resolves(undefined);
      await block('New project').action();
      const { validate } = promptText.firstCall.args[0];

      expect(validate('')).to.equal('Enter a name');
      expect(validate('R@me')).to.match(/^Invalid name/);
      expect(validate('Paris north')).to.equal('"Paris north" already exists');
      expect(validate('Rome')).to.be.true;
      expect(() => mpe.action.createProject('bookmarks', ' Paris north ')).to.throw('"Paris north" already exists');
    });

    it('clears the default project instead of deleting it', () => {
      const [standard, paris] = list();
      const action = inner('action');
      expect([action.title(standard), action.icon(standard)]).to.deep.equal(['Clear', 'delete_sweep']);
      expect([action.title(paris), action.icon(paris)]).to.deep.equal(['Delete', 'delete']);
      localStorage.setItem('key-bookmarks', '{"portals":{}}');
      globalThis.confirm = () => true;

      expect(action.action(standard)).to.equal('Cleared');

      expect(localStorage.getItem('key-bookmarks')).to.be.null;
      expect(list().map((project) => project.id)).to.deep.equal(['key-bookmarks', paris.id]);
      expect(mpe.data.getCurrKeyPj('bookmarks')).to.equal('key-bookmarks');
      expect(mpe.obj.projects.bookmarks.func_post.called).to.be.true;
    });

    it('uses only icons of the bundled font', () => {
      const bundled = readFileSync(new URL('../../core/icons/icons.txt', import.meta.url), 'utf8')
        .split('\n')
        .map((line) => line.replace(/#.*/, '').trim())
        .filter(Boolean);
      const icons = [page().shortcut.icon, ...list().map((project) => inner('action').icon(project))];

      expect(bundled).to.include.members(icons);
    });

    it('deletes a project once confirmed, keeping the one in use', () => {
      const [, paris] = list();

      globalThis.confirm = () => false;
      expect(inner('action').action(paris)).to.be.undefined;
      expect(mpe.data.getProjects('bookmarks')).to.have.length(1);

      globalThis.confirm = () => true;
      expect(inner('action').action(paris)).to.equal('Deleted');

      expect(mpe.data.getProjects('bookmarks')).to.be.empty;
      expect(localStorage.getItem(paris.id)).to.be.null;
      expect(mpe.data.getCurrKeyPj('bookmarks')).to.equal('key-bookmarks');
      expect(mpe.obj.projects.bookmarks.func_setKey.called).to.be.false;
      // so sync of the plugin data learns that the project is gone
      expect(window.runHooks.calledWithMatch('mpe', { event: 'delete', data: { namespace: 'bookmarks', deletedStorage: paris.id } })).to.be.true;
    });

    it('switches to the default project when the one in use is deleted', () => {
      const [, paris] = list();
      inner('choice').action(paris);
      globalThis.confirm = () => true;

      inner('action').action(paris);

      expect(mpe.data.getCurrKeyPj('bookmarks')).to.equal('key-bookmarks');
      expect(window.runHooks.calledWithMatch('mpe', { event: 'switch', data: { prevStorage: paris.id, currentStorage: 'key-bookmarks' } })).to.be.true;
    });
  });

  it('shows a plugin in the sidebar by its option', () => {
    register('bookmarks');
    expect(mpe.data.isInSidebar('bookmarks')).to.be.false;

    options.set('mpe.sidebar_bookmarks', true);

    expect(mpe.data.isInSidebar('bookmarks')).to.be.true;
  });

  it('moves the sidebar flag of a plugin from plugin-mpe to its option, and drops the manager list', () => {
    localStorage.setItem('plugin-mpe', JSON.stringify({ settings: { manager: ['bookmarks'], sidebar: ['bookmarks', 'other'], current: {} } }));
    mpe.storage.checkStorage();

    register('bookmarks');

    expect(options.get('mpe.sidebar_bookmarks')).to.be.true;
    expect(JSON.parse(localStorage.getItem('plugin-mpe'))).to.deep.equal({ settings: { sidebar: ['other'], current: {} } });
  });
});

describe('multi-projects-extension projects and sidebar', () => {
  let replaced;

  const register = (namespace, extra = {}) =>
    mpe.setMultiProjects({
      namespace,
      title: `${namespace} title`,
      defaultKey: `key-${namespace}`,
      func_setKey: sinon.spy(),
      func_post: sinon.spy(),
      ...extra,
    });

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '<div id="sidebar"></div>';
    replaced = { runHooks: window.runHooks, iitcLoaded: window.iitcLoaded, refresh: options.refresh, confirm: globalThis.confirm };
    window.runHooks = sinon.spy();
    window.iitcLoaded = true;
    options.refresh = sinon.spy();
    sinon.stub(console, 'log');
    mpe.obj.projects = {};
    mpe.isReady = true;
    mpe.storage.checkStorage();
  });

  afterEach(() => {
    Object.assign(window, { runHooks: replaced.runHooks, iitcLoaded: replaced.iitcLoaded });
    options.refresh = replaced.refresh;
    globalThis.confirm = replaced.confirm;
    sinon.restore();
    delete options._pages[mpe.PAGE_ID];
    document.body.innerHTML = '';
  });

  it('turns project names into storage keys and back', () => {
    register('bookmarks');

    expect(mpe.data.nameToField('bookmarks', 'Paris north')).to.equal('MPE_key-bookmarksParis___north');
    expect(mpe.data.fieldToName('bookmarks', 'MPE_key-bookmarksParis___north')).to.equal('Paris north');
    expect(mpe.data.validateName('a-Z_0 ()[]')).to.be.true;
    expect(mpe.data.validateName('a.b')).to.be.false;
  });

  it('finds the projects of a plugin in localStorage', () => {
    localStorage.setItem('MPE_key-bookmarksA', '{}');
    localStorage.setItem('MPE_key-drawToolsB', '[]');
    localStorage.setItem('key-bookmarks', '{}');
    register('bookmarks');

    expect(mpe.data.getProjects('bookmarks')).to.deep.equal(['MPE_key-bookmarksA']);
    expect(mpe.storage.NAME).to.equal('plugin-mpe');
  });

  it('remembers the project in use only when it is not the default one', () => {
    register('bookmarks');

    mpe.data.saveKeyPj('bookmarks', 'MPE_key-bookmarksA');
    expect(JSON.parse(localStorage.getItem('plugin-mpe'))).to.deep.equal({ settings: { sidebar: [], current: { bookmarks: 'MPE_key-bookmarksA' } } });
    expect(mpe.data.getSavedKeyPj('bookmarks')).to.equal('MPE_key-bookmarksA');

    mpe.data.saveKeyPj('bookmarks', 'key-bookmarks');
    expect(JSON.parse(localStorage.getItem('plugin-mpe'))).to.deep.equal({ settings: { sidebar: [], current: {} } });
  });

  it('switches to the remembered project when the plugin registers, and forgets one that is gone', () => {
    localStorage.setItem('MPE_key-bookmarksA', '{}');
    localStorage.setItem(
      'plugin-mpe',
      JSON.stringify({ settings: { sidebar: [], current: { bookmarks: 'MPE_key-bookmarksA', drawTools: 'MPE_key-drawToolsGone' } } })
    );
    mpe.storage.checkStorage();

    register('bookmarks');
    register('drawTools');

    expect(mpe.data.getCurrKeyPj('bookmarks')).to.equal('MPE_key-bookmarksA');
    expect(mpe.obj.projects.bookmarks.func_setKey.calledOnceWithExactly('MPE_key-bookmarksA')).to.be.true;
    expect(mpe.data.getCurrKeyPj('drawTools')).to.equal('key-drawTools');
    expect(mpe.data.getSavedKeyPj('drawTools')).to.be.undefined;
  });

  it('keeps a registration until it is set up', () => {
    mpe.isReady = false;
    register('bookmarks');
    expect(mpe.obj.projects).to.deep.equal({});
  });

  it('ignores a registration without its functions', () => {
    mpe.setMultiProjects({ namespace: 'x', defaultKey: 'k' });
    expect(mpe.obj.projects).to.deep.equal({});
  });

  it('fills in the defaults of a registration', () => {
    register('bookmarks');

    const project = mpe.obj.projects.bookmarks;
    expect(project).to.include({ namespace: 'bookmarks', title: 'bookmarks title', icon: '', fa: '', defaultKey: 'key-bookmarks', currKey: 'key-bookmarks' });
    expect(project.pj).to.deep.equal([]);
    expect(project.func_pre).to.be.a('function');
  });

  it('runs the switch through the plugin and tells of it in the mpe hook', () => {
    const order = [];
    register('bookmarks', {
      func_pre: () => order.push('pre'),
      func_setKey: (key) => order.push(`set ${key}`),
      func_post: () => order.push('post'),
    });

    mpe.action.switchProject('bookmarks', 'MPE_key-bookmarksA');

    expect(order).to.deep.equal(['pre', 'set MPE_key-bookmarksA', 'post']);
    expect(
      window.runHooks.calledWithExactly('mpe', {
        event: 'switch',
        data: {
          namespace: 'bookmarks',
          title: 'bookmarks title',
          defaultStorage: 'key-bookmarks',
          prevStorage: 'key-bookmarks',
          currentStorage: 'MPE_key-bookmarksA',
        },
      })
    ).to.be.true;
  });

  describe('sidebar', () => {
    const entries = () => document.querySelectorAll('#sidebar #multi-projects.mpeSidebar .mpe');

    it('adds the container once', () => {
      mpe.ui.appendContainerInSidebar();
      mpe.ui.appendContainerInSidebar();
      expect(document.querySelectorAll('#multi-projects')).to.have.length(1);
      expect(document.getElementById('multi-projects').className).to.equal('mpeSidebar list-group');
    });

    it('shows a plugin with its icon, its projects and their actions, and hides it again', () => {
      localStorage.setItem('MPE_key-bookmarksParis___north', '{}');
      register('bookmarks', { icon: 'star' });

      options.set('mpe.sidebar_bookmarks', true);
      expect(entries()).to.have.length(1);
      const entry = entries()[0];
      expect(entry.className).to.equal('mpe manager bookmarks list-group-item');
      expect(entry.dataset.mpe).to.equal('bookmarks');
      expect(entry.firstElementChild.outerHTML).to.equal('<iitc-icon class="left" data-popover="bookmarks title">star</iitc-icon>');
      expect(entry.querySelector('h4').textContent).to.equal('bookmarks title');
      expect([...entry.querySelectorAll('option')].map((option) => [option.value, option.textContent, option.selected])).to.deep.equal([
        ['key-bookmarks', 'Default Project', true],
        ['MPE_key-bookmarksParis___north', 'Paris north', false],
      ]);

      options.set('mpe.sidebar_bookmarks', true);
      expect(entries()).to.have.length(1);

      options.set('mpe.sidebar_bookmarks', false);
      expect(entries()).to.have.length(0);
    });

    it('falls back to the Font Awesome class or the title for the icon', () => {
      register('bookmarks', { fa: 'fa-star' });
      register('drawTools');
      window.plugin.faIcon = true;
      try {
        options.set('mpe.sidebar_bookmarks', true);
        options.set('mpe.sidebar_drawTools', true);
        expect(entries()[1].firstElementChild.outerHTML).to.equal('<i class="left fa nofa" data-popover="drawTools title"></i>');
        expect(entries()[0].firstElementChild.outerHTML).to.equal('<i class="left fa fa-star" data-popover="bookmarks title"></i>');
      } finally {
        delete window.plugin.faIcon;
      }
      options.set('mpe.sidebar_drawTools', false);
      options.set('mpe.sidebar_drawTools', true);
      expect(entries()[1].firstElementChild.outerHTML).to.equal('<i class="left fa" data-popover="drawTools title">dra</i>');
    });

    it('switches the project chosen in the sidebar', () => {
      localStorage.setItem('MPE_key-bookmarksA', '{}');
      register('bookmarks');
      options.set('mpe.sidebar_bookmarks', true);
      const select = entries()[0].querySelector('select');

      select.value = 'MPE_key-bookmarksA';
      // jsdom runs no inline handlers: run it as the browser would
      new Function(select.getAttribute('onchange')).call(select);

      expect(mpe.data.getCurrKeyPj('bookmarks')).to.equal('MPE_key-bookmarksA');
      expect([...entries()[0].querySelectorAll('option')].map((option) => option.selected)).to.deep.equal([false, true]);
    });

    it('adds, removes and redraws the options of a plugin', () => {
      register('bookmarks');
      options.set('mpe.sidebar_bookmarks', true);
      const values = () => [...entries()[0].querySelectorAll('option')].map((option) => [option.value, option.textContent]);

      mpe.ui.appendOption('bookmarks', 'MPE_key-bookmarksRome');
      expect(values()).to.deep.equal([
        ['key-bookmarks', 'Default Project'],
        ['MPE_key-bookmarksRome', 'Rome'],
      ]);

      mpe.ui.deleteOption('bookmarks', 'key-bookmarks');
      mpe.ui.deleteOption('bookmarks', 'MPE_key-bookmarksRome');
      expect(values()).to.deep.equal([['key-bookmarks', 'Default Project']]);

      mpe.data.addStorageToPJ('bookmarks', 'MPE_key-bookmarksB');
      mpe.ui.redrawHTMLOptions('bookmarks');
      expect(values()).to.deep.equal([
        ['key-bookmarks', 'Default Project'],
        ['MPE_key-bookmarksB', 'B'],
      ]);
    });
  });

  it('adds its stylesheet', () => {
    mpe.setupCSS();
    const style = document.head.lastElementChild;
    expect(style.tagName).to.equal('STYLE');
    expect(style.textContent).to.include('.mpe .left{float:left;}');
    // set as HTML, which turns the NUL character into U+FFFD, as CSS would
    expect(style.textContent).to.include("#sidebar .mpeSidebar .mpe > .fa.nofa:before{content:'\uFFFD';}");
    style.remove();
  });
});
