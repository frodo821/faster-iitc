// @author         ZasoGD
// @name           Multi Projects Extension
// @category       Controls
// @version        0.2.0
// @description    Create separated projects in some plugins.

import type { OptionBlock, RepeatItem } from '../core/code/options';

/** A plugin with projects, as it registers with setMultiProjects. */
interface MpeSettings {
  namespace?: string;
  title?: string;
  /** Material Symbols ligature name */
  icon?: string;
  /** Font Awesome css class */
  fa?: string;
  /** the localStorage key of the default project */
  defaultKey?: string;
  /** points the plugin at the localStorage key of a project */
  func_setKey?(newKey: string): void;
  /** run before the key changes */
  func_pre?(): void;
  /** run after the key changes, to load the project */
  func_post?(): void;
}

/** A registered plugin with projects, in window.plugin.mpe.obj.projects. */
interface MpeProject {
  namespace: string;
  title: string;
  icon: string;
  fa: string;
  defaultKey: string;
  /** the localStorage key of the project in use */
  currKey: string;
  func_setKey(newKey: string): void;
  func_pre(): void;
  func_post(): void;
  /** the localStorage keys of the projects other than the default one */
  pj: string[];
}

/** What plugin-mpe in localStorage holds. */
interface MpeStoredOptions {
  settings: {
    /** the plugins whose sidebar flag was not yet moved to their option */
    sidebar: string[];
    /** the project in use of each plugin, when it is not the default one */
    current?: Record<string, string>;
    /** the projects hidden in the manager dialog, dropped */
    manager?: unknown;
  };
}

/** What `mpe` hooks are run with. */
interface MpeHookData {
  event: 'switch' | 'delete';
  data: {
    namespace: string;
    title: string;
    defaultStorage: string;
    prevStorage: string;
    currentStorage: string;
    deletedStorage?: string;
  };
}

/** A project, as the options page lists it. */
interface MpeProjectChoice {
  id: string;
  title: string;
}

interface Mpe {
  (): void;
  data: {
    validateName(rname: string): boolean;
    nameToField(PJ: string, name: string): string;
    fieldToName(PJ: string, field: string): string;
    getCurrKeyPj(PJ: string): string;
    getPreKeyPj(PJ: string): string;
    getProjects(PJ: string): string[];
    getSavedKeyPj(PJ: string): string | undefined;
    saveKeyPj(PJ: string, storageKey: string): void;
    isInSidebar(PJ: string): boolean;
    migrateSidebar(PJ: string): void;
    getFaClass(PJ: string): string;
    getIcon(PJ: string): string;
    getTitle(PJ: string): string;
    addStorageToPJ(PJ: string, storage: string): void;
    removeStorageFromPJ(PJ: string, storage: string): void;
    setDefaultKey(PJ: string): void;
    setKey(PJ: string, keyName: string): void;
    scanStorageForAll(): void;
    scanStorageForOne(name: string): void;
    checkName(PJ: string, name: string): true | string;
  };
  storage: {
    NAME: string;
    saveStorage(): void;
    loadStorage(): void;
    checkStorage(): void;
    addStorage(storage: string): void;
    removeStorage(storage: string): void;
  };
  obj: {
    projects: Record<string, MpeProject>;
    opt: MpeStoredOptions;
  };
  ui: {
    deleteOption(PJ: string, storageName: string): void;
    appendOption(PJ: string, storageName: string): void;
    redrawHTMLOptions(PJ: string): void;
    appendContainerInSidebar(): void;
    toggleSidebar(PJ: string): void;
  };
  getHTML: {
    projectOptions(PJ: string): string;
    project(PJ: string): string;
  };
  dialog: {
    insertNameNewProject(): string | false;
  };
  action: {
    switchProject(PJ: string, storageKey: string): void;
    createNewProject(PJ: string, label?: string): false | undefined;
    createProject(PJ: string, text: string): void;
    deleteProject(PJ: string, storage?: string): boolean;
    reportDelete(PJ: string, storageKey: string): void;
    restoreProject(PJ: string): void;
  };
  isReady: boolean;
  setMultiProjects(settings: MpeSettings): void;
  PAGE_ID: string;
  projectChoices(PJ: string): MpeProjectChoice[];
  registerOptions(): void;
  setupCSS(): void;
}

declare global {
  interface IITCPlugins {
    mpe: Mpe;
  }
}

const changelog = [
  {
    version: '0.2.0',
    changes: [
      'Register projects regardless of plugin load order',
      'Keep the selected project across reloads',
      'Ignore a scan for a project that is not registered',
      'Draw icons from the bundled font',
    ],
  },
  {
    version: '0.1.5',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.4',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.3',
    changes: ['IITC.toolbox API is used to create plugin buttons'],
  },
  {
    version: '0.1.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

//
// How to implement MPE in your plugin: https://github.com/IITC-CE/ingress-intel-total-conversion/wiki/Multi-Projects-Extension
//

// use own namespace for plugin
window.plugin.mpe = function () {} as Mpe;

window.plugin.mpe.data = {} as Mpe['data'];
window.plugin.mpe.storage = {} as Mpe['storage'];
window.plugin.mpe.obj = {} as Mpe['obj'];
window.plugin.mpe.data = {} as Mpe['data'];
window.plugin.mpe.ui = {} as Mpe['ui'];
window.plugin.mpe.getHTML = {} as Mpe['getHTML'];
window.plugin.mpe.dialog = {} as Mpe['dialog'];
window.plugin.mpe.action = {} as Mpe['action'];

window.plugin.mpe.obj.projects = {};
window.plugin.mpe.obj.opt = { settings: { sidebar: [] } };

const pendingProjects: MpeSettings[] = [];
window.plugin.mpe.isReady = false;

// ------------------------------------------------------
// STORAGE
// ------------------------------------------------------
window.plugin.mpe.storage.NAME = 'plugin-mpe';
window.plugin.mpe.storage.saveStorage = function () {
  window.localStorage[window.plugin.mpe.storage.NAME] = JSON.stringify(window.plugin.mpe.obj.opt);
};
window.plugin.mpe.storage.loadStorage = function () {
  window.plugin.mpe.obj.opt = JSON.parse(window.localStorage[window.plugin.mpe.storage.NAME]);
  // the projects hidden in the manager dialog, which the options page replaces
  delete window.plugin.mpe.obj.opt.settings.manager;
};
window.plugin.mpe.storage.checkStorage = function () {
  if (window.localStorage[window.plugin.mpe.storage.NAME] === undefined) {
    window.plugin.mpe.obj.opt = { settings: { sidebar: [] } };
    window.plugin.mpe.storage.saveStorage();
  }
  window.plugin.mpe.storage.loadStorage();
};

window.plugin.mpe.storage.addStorage = function (storage: string) {
  window.localStorage[storage] = '';
};
window.plugin.mpe.storage.removeStorage = function (storage: string) {
  delete window.localStorage[storage];
};

// ------------------------------------------------------
// DATA
// ------------------------------------------------------
// Format the string
window.plugin.mpe.data.validateName = function (rname: string) {
  const name = rname.toString();
  const pattern = new RegExp(/^[a-zA-Z0-9_\- ()[\]]/);
  for (let i = 0; i < name.length; i++) {
    if (!pattern.test(name[i])) {
      return false;
    }
  }
  return true;
};
window.plugin.mpe.data.nameToField = function (PJ: string, name: string) {
  const preKey = 'MPE_' + window.plugin.mpe.data.getPreKeyPj(PJ);
  let field = name;

  field = field.replace(/ /g, '___');
  field = preKey + field;
  return field;
};
window.plugin.mpe.data.fieldToName = function (PJ: string, field: string) {
  const preKey = 'MPE_' + window.plugin.mpe.data.getPreKeyPj(PJ);
  let name = field;

  name = name.replace(preKey, '');
  name = name.replace(/___/g, ' ');
  return name;
};

window.plugin.mpe.data.getCurrKeyPj = function (PJ: string) {
  return window.plugin.mpe.obj.projects[PJ].currKey;
};
window.plugin.mpe.data.getPreKeyPj = function (PJ: string) {
  return window.plugin.mpe.obj.projects[PJ].defaultKey;
};
window.plugin.mpe.data.getProjects = function (PJ: string) {
  return window.plugin.mpe.obj.projects[PJ].pj;
};

// the default project is the absence of an entry, so old storages need no migration
window.plugin.mpe.data.getSavedKeyPj = (PJ: string) => window.plugin.mpe.obj.opt.settings.current?.[PJ];
window.plugin.mpe.data.saveKeyPj = (PJ: string, storageKey: string) => {
  const { settings } = window.plugin.mpe.obj.opt;
  settings.current ??= {};

  if (storageKey === window.plugin.mpe.data.getPreKeyPj(PJ)) {
    delete settings.current[PJ];
  } else {
    settings.current[PJ] = storageKey;
  }
  window.plugin.mpe.storage.saveStorage();
};

window.plugin.mpe.data.isInSidebar = (PJ: string) => IITC.options.get(`mpe.sidebar_${PJ}`) === true;

// the sidebar flags were kept in plugin-mpe: each moves to its option once its plugin registers
window.plugin.mpe.data.migrateSidebar = (PJ: string) => {
  const { sidebar } = window.plugin.mpe.obj.opt.settings;
  if (!sidebar?.includes(PJ)) return;
  IITC.options.set(`mpe.sidebar_${PJ}`, true);
  sidebar.splice(sidebar.indexOf(PJ), 1);
  window.plugin.mpe.storage.saveStorage();
};

window.plugin.mpe.data.getFaClass = function (PJ: string) {
  return window.plugin.mpe.obj.projects[PJ].fa;
};
window.plugin.mpe.data.getIcon = function (PJ: string) {
  return window.plugin.mpe.obj.projects[PJ].icon;
};
window.plugin.mpe.data.getTitle = function (PJ: string) {
  return window.plugin.mpe.obj.projects[PJ].title;
};

window.plugin.mpe.data.addStorageToPJ = function (PJ: string, storage: string) {
  window.plugin.mpe.obj.projects[PJ].pj.push(storage);
};
window.plugin.mpe.data.removeStorageFromPJ = function (PJ: string, storage: string) {
  const index = window.plugin.mpe.obj.projects[PJ].pj.indexOf(storage);
  if (index >= 0) {
    window.plugin.mpe.obj.projects[PJ].pj.splice(index, 1);
  }
};
window.plugin.mpe.data.setDefaultKey = function (PJ: string) {
  // getPreKeyPj without the plugin, as ever
  window.plugin.mpe.obj.projects[PJ].currKey = (window.plugin.mpe.data.getPreKeyPj as (PJ?: string) => string)();
};
window.plugin.mpe.data.setKey = function (PJ: string, keyName: string) {
  window.plugin.mpe.obj.projects[PJ].currKey = keyName;
};

window.plugin.mpe.data.scanStorageForAll = function () {
  const list = window.plugin.mpe.obj.projects;
  for (const name in list) {
    window.plugin.mpe.data.scanStorageForOne(name);
  }
};
window.plugin.mpe.data.scanStorageForOne = function (name: string) {
  const PROJ = window.plugin.mpe.obj.projects[name];
  // not registered yet: setMultiProjects scans as soon as it is
  if (!PROJ) {
    return;
  }
  PROJ.pj = [];

  //        if(window.localStorage[PROJ.defaultKey] !== undefined){
  for (const field in window.localStorage) {
    if (field.includes('MPE_' + PROJ.defaultKey)) {
      PROJ.pj.push(field);
    }
  }
  //        }
  IITC.options.refresh(window.plugin.mpe.PAGE_ID);
};

// ------------------------------------------------------
// HTML and UI
// ------------------------------------------------------
window.plugin.mpe.getHTML.projectOptions = function (PJ: string) {
  const PROJ = window.plugin.mpe.obj.projects[PJ];
  let html = '';
  let active = '';
  if (PROJ.currKey === PROJ.defaultKey) {
    active = 'selected';
  }
  html += `<option ${active} value="${PROJ.defaultKey}">Default Project</option>`;

  for (const index in PROJ.pj) {
    const nameMultiStorage = PROJ.pj[index];
    const label = nameMultiStorage.replace('MPE_' + PROJ.defaultKey, '');

    const selected = PROJ.currKey === nameMultiStorage ? 'selected' : '';
    html += `<option ${selected} value="${nameMultiStorage}">${window.plugin.mpe.data.fieldToName(PJ, label)}</option>`;
  }
  return html;
};
window.plugin.mpe.getHTML.project = function (PJ: string) {
  const PROJ = window.plugin.mpe.obj.projects[PJ];
  let listElem = '';
  const txtNew = '<iitc-icon fallback="+">add</iitc-icon>';
  const txtDel = '<iitc-icon fallback="X">delete</iitc-icon>';

  listElem += `<div class="mpe manager ${PJ} list-group-item" data-mpe="${PJ}">`;
  listElem += `<h4>${PROJ.title}</h4>`;
  listElem += `<a class="left" onclick="window.plugin.mpe.action.deleteProject('${PJ}');return false;" data-popover="Delete Current" aria-label="Delete Current">${txtDel}</a>`;
  listElem += `<a class="right" onclick="window.plugin.mpe.action.createNewProject('${PJ}');return false;" data-popover="Create New" aria-label="Create New">${txtNew}</a>`;
  listElem += `<select class="left" onchange="window.plugin.mpe.action.switchProject('${PJ}', this.value);return false;">`;

  listElem += window.plugin.mpe.getHTML.projectOptions(PJ);

  listElem += '</select>';
  listElem += '<div class="clear"></div>';
  listElem += '</div>';

  return listElem;
};
window.plugin.mpe.ui.deleteOption = function (PJ: string, storageName: string) {
  const PROJ = window.plugin.mpe.obj.projects[PJ];
  if (storageName !== PROJ.defaultKey) {
    //            $('.mpeManager select.'+PJ+' option[value = "'+storageName+'"]').remove();
    document.querySelectorAll(`.mpe[data-mpe="${PJ}"] select option[value = "${storageName}"]`).forEach((option) => option.remove());
  }
};
window.plugin.mpe.ui.appendOption = function (PJ: string, storageName: string) {
  const opt = `<option value="${storageName}">${window.plugin.mpe.data.fieldToName(PJ, storageName)}</option>`;
  //        $('.mpeManager select.'+PJ+'').append(opt);
  document.querySelectorAll(`.mpe[data-mpe="${PJ}"] select`).forEach((select) => select.insertAdjacentHTML('beforeend', opt));
};
window.plugin.mpe.ui.redrawHTMLOptions = function (PJ: string) {
  const html = window.plugin.mpe.getHTML.projectOptions(PJ);
  document.querySelectorAll(`.mpe[data-mpe="${PJ}"] select`).forEach((select) => (select.innerHTML = html));
};

window.plugin.mpe.ui.appendContainerInSidebar = function () {
  if (!document.querySelector('#multi-projects.mpeSidebar')) {
    document.getElementById('sidebar')?.insertAdjacentHTML('beforeend', '<div id="multi-projects" class="mpeSidebar list-group"></div>');
  }
};

// ------------------------------------------------------
// DIALOGS
// ------------------------------------------------------
window.plugin.mpe.dialog.insertNameNewProject = function () {
  const promptAction = prompt('Choose a Project Name.\nNB: you can use only a-z, A-Z, 0-9, "() []" and " "', '');

  if (promptAction !== null && promptAction !== '') {
    return promptAction;
  }
  return false;
};

// ------------------------------------------------------
// VISIBILITY IN SIDEBAR
// ------------------------------------------------------
window.plugin.mpe.ui.toggleSidebar = function (PJ: string) {
  const entry = document.querySelectorAll('.mpeSidebar .mpe.' + PJ);

  if (!window.plugin.mpe.data.isInSidebar(PJ)) {
    entry.forEach((element) => element.remove());
  } else if (entry.length === 0) {
    const icon = getProjectIcon(PJ);
    const template = document.createElement('template');
    template.innerHTML = window.plugin.mpe.getHTML.project(PJ);
    const newEntry = template.content.firstElementChild as HTMLElement;
    newEntry.insertAdjacentHTML('afterbegin', icon);
    // as jQuery did: the last sidebar container gets the entry, any other a copy
    const sidebars = document.querySelectorAll('.mpeSidebar');
    sidebars.forEach((sidebar, index) => sidebar.append(index === sidebars.length - 1 ? newEntry : newEntry.cloneNode(true)));
  }
};

function getProjectIcon(PJ: string) {
  const title = window.plugin.mpe.data.getTitle(PJ);

  const icon = window.plugin.mpe.data.getIcon(PJ);
  if (icon.length !== 0) {
    return '<iitc-icon class="left" data-popover="' + title + '">' + icon + '</iitc-icon>';
  }

  if (window.plugin.faIcon) {
    let fa = window.plugin.mpe.data.getFaClass(PJ);
    fa = fa.length !== 0 ? fa : 'nofa';
    return '<i class="left fa ' + fa + '" data-popover="' + title + '"></i>';
  }

  const short = title ? title.substr(0, 3) : 'n/a';
  return '<i class="left fa" data-popover="' + title + '">' + short + '</i>';
}

// ------------------------------------------------------
// ACTIONS
// ------------------------------------------------------
window.plugin.mpe.action.switchProject = function (PJ: string, storageKey: string) {
  const pj = window.plugin.mpe.obj.projects[PJ];
  const oldKey = pj.currKey;

  // change in obj
  window.plugin.mpe.data.setKey(PJ, storageKey);
  window.plugin.mpe.data.saveKeyPj(PJ, storageKey);

  pj.func_pre();

  // change in plugin
  pj.func_setKey(storageKey);
  console.log(`MULTI PROJECTS: switch "${pj.title}" storage to "${storageKey}".`);

  pj.func_post();

  window.plugin.mpe.ui.redrawHTMLOptions(PJ);
  IITC.options.refresh(window.plugin.mpe.PAGE_ID);

  const data: MpeHookData = {
    event: 'switch',
    data: {
      namespace: pj.namespace,
      title: pj.title,
      defaultStorage: pj.defaultKey,
      prevStorage: oldKey,
      currentStorage: storageKey,
    },
  };

  window.runHooks('mpe', data);
};

window.plugin.mpe.action.createNewProject = function (PJ: string, label?: string) {
  const name = label !== undefined ? label : window.plugin.mpe.dialog.insertNameNewProject();
  if (name === false || name === '') {
    return false;
  }

  try {
    window.plugin.mpe.action.createProject(PJ, name);
  } catch (e) {
    alert(`Failed. ${(e as Error).message}`);
  }
};

// true, or why a project cannot have this name
window.plugin.mpe.data.checkName = (PJ: string, name: string) => {
  if (name === '') return 'Enter a name';
  if (!window.plugin.mpe.data.validateName(name)) return 'Invalid name: use only a-z, A-Z, 0-9, _, -, (), [] and spaces';
  if (window.plugin.mpe.data.getProjects(PJ).includes(window.plugin.mpe.data.nameToField(PJ, name))) return `"${name}" already exists`;
  return true;
};

// creates the project and switches to it; throws for a name that cannot be used
window.plugin.mpe.action.createProject = (PJ: string, text: string) => {
  const name = text.trim();
  const check = window.plugin.mpe.data.checkName(PJ, name);
  if (check !== true) throw new Error(check);

  const storageName = window.plugin.mpe.data.nameToField(PJ, name);
  window.plugin.mpe.data.addStorageToPJ(PJ, storageName);
  window.plugin.mpe.action.switchProject(PJ, storageName);
};
window.plugin.mpe.action.deleteProject = function (PJ: string, storage?: string) {
  if (storage === undefined) {
    storage = window.plugin.mpe.data.getCurrKeyPj(PJ);
  }

  const PROJ = window.plugin.mpe.obj.projects[PJ];
  const title = PROJ.title;
  let label = window.plugin.mpe.data.fieldToName(PJ, storage);
  if (storage === PROJ.defaultKey) {
    label = 'Default Project';
  }

  const promptAction = confirm(`The "${label}" project data in "${title}" will be deleted. Are you sure?`);
  if (promptAction) {
    //            window.plugin.mpe.ui.deleteOption(PJ, storage);
    window.plugin.mpe.data.removeStorageFromPJ(PJ, storage);
    window.plugin.mpe.storage.removeStorage(storage);

    //            window.plugin.mpe.data.setDefaultKey(PJ);

    if (storage === PROJ.currKey) {
      // to switch to default_key and load the default storage
      const defaultKey = window.plugin.mpe.data.getPreKeyPj(PJ);
      window.plugin.mpe.action.switchProject(PJ, defaultKey);
    } else {
      window.plugin.mpe.action.reportDelete(PJ, storage);
    }
  }
  return promptAction;
};

// a project other than the one in use is gone: the plugin keeps its project, and learns of the deletion
// through the same hook as of a switch, which is how sync of its data finds the projects that are gone
window.plugin.mpe.action.reportDelete = (PJ: string, storageKey: string) => {
  const pj = window.plugin.mpe.obj.projects[PJ];
  window.plugin.mpe.ui.redrawHTMLOptions(PJ);
  IITC.options.refresh(window.plugin.mpe.PAGE_ID);
  window.runHooks('mpe', {
    event: 'delete',
    data: {
      namespace: pj.namespace,
      title: pj.title,
      defaultStorage: pj.defaultKey,
      prevStorage: pj.currKey,
      currentStorage: pj.currKey,
      deletedStorage: storageKey,
    },
  } satisfies MpeHookData);
};

// ------------------------------------------------------

window.plugin.mpe.setMultiProjects = function (settings: MpeSettings) {
  // setup may not have run yet: it replays whatever registered before it
  if (!window.plugin.mpe.isReady) {
    pendingProjects.push(settings);
    return;
  }

  window.plugin.mpe.storage.loadStorage();
  window.plugin.mpe.ui.appendContainerInSidebar();

  if (settings.namespace && settings.defaultKey && settings.func_setKey && settings.func_post) {
    if (!settings.title) {
      settings.title = 'Untitled';
    }
    if (!settings.icon) {
      settings.icon = '';
    }
    if (!settings.fa) {
      settings.fa = '';
    }
    if (!settings.func_pre) {
      settings.func_pre = () => {};
    }

    const newMPE: MpeProject = {
      namespace: settings.namespace,
      title: settings.title,
      icon: settings.icon,
      fa: settings.fa,
      defaultKey: settings.defaultKey,
      currKey: settings.defaultKey,
      func_setKey: settings.func_setKey,
      func_pre: settings.func_pre,
      func_post: settings.func_post,
      pj: [],
    };

    window.plugin.mpe.obj.projects[settings.namespace] = newMPE;
    window.plugin.mpe.registerOptions();
    window.plugin.mpe.data.migrateSidebar(settings.namespace);
    window.plugin.mpe.data.scanStorageForOne(settings.namespace);
    window.plugin.mpe.ui.toggleSidebar(settings.namespace);
    window.plugin.mpe.action.restoreProject(settings.namespace);
  }
};

// plugins always register on their default key, so an earlier choice is re-applied here
window.plugin.mpe.action.restoreProject = (PJ: string) => {
  // the switch runs plugin code that expects every plugin to be set up
  if (!window.iitcLoaded) {
    window.addHook('iitcLoaded', () => window.plugin.mpe.action.restoreProject(PJ));
    return;
  }

  const storageKey = window.plugin.mpe.data.getSavedKeyPj(PJ);
  if (storageKey === undefined || storageKey === window.plugin.mpe.data.getCurrKeyPj(PJ)) return;

  // the project may have been deleted in another tab
  if (!window.plugin.mpe.data.getProjects(PJ).includes(storageKey)) {
    window.plugin.mpe.data.saveKeyPj(PJ, window.plugin.mpe.data.getPreKeyPj(PJ));
    return;
  }

  window.plugin.mpe.action.switchProject(PJ, storageKey);
};

// ------------------------------------------------------
// OPTIONS
// ------------------------------------------------------
window.plugin.mpe.PAGE_ID = 'multi-projects-extension';

window.plugin.mpe.projectChoices = (PJ: string) => [
  { id: window.plugin.mpe.data.getPreKeyPj(PJ), title: 'Default project' },
  ...window.plugin.mpe.data.getProjects(PJ).map((storageKey) => ({ id: storageKey, title: window.plugin.mpe.data.fieldToName(PJ, storageKey) })),
];

// a section for every plugin registered so far, in the order they registered, so the blocks already drawn
// keep their place; the page is declared again as each plugin registers. The project in use stays in
// plugin-mpe, on this device only
window.plugin.mpe.registerOptions = () => {
  const projects = Object.keys(window.plugin.mpe.obj.projects);
  IITC.options.register(window.plugin.mpe.PAGE_ID, {
    title: 'Multi Projects',
    namespace: 'mpe',
    shortcut: { label: 'MultiProjects', icon: 'folder_copy' },
    blocks: [
      { type: 'text', text: 'No plugin with projects is enabled. Bookmarks and Draw Tools have them', visible: projects.length === 0 },
      ...projects.flatMap((PJ): OptionBlock[] => {
        const isDefault = (project: RepeatItem) => project.id === window.plugin.mpe.data.getPreKeyPj(PJ);
        return [
          { type: 'heading', title: window.plugin.mpe.data.getTitle(PJ) },
          {
            type: 'repeat',
            over: () => window.plugin.mpe.projectChoices(PJ),
            // blocks of a repeat are always given their item
            blocks: [
              {
                type: 'choice',
                title: 'In use',
                selected: (project?: RepeatItem) => project!.id === window.plugin.mpe.data.getCurrKeyPj(PJ),
                action: (project?: RepeatItem) => window.plugin.mpe.action.switchProject(PJ, project!.id),
              },
              {
                type: 'action',
                // the default project stays, emptied
                title: (project?: RepeatItem) => (isDefault(project!) ? 'Clear' : 'Delete'),
                icon: (project?: RepeatItem) => (isDefault(project!) ? 'delete_sweep' : 'delete'),
                action: (project?: RepeatItem) => {
                  if (!window.plugin.mpe.action.deleteProject(PJ, project!.id)) return undefined;
                  return isDefault(project!) ? 'Cleared' : 'Deleted';
                },
              },
            ],
          },
          {
            type: 'action',
            title: 'New project',
            action: async () => {
              const name = await IITC.utils.promptText({
                title: `New project in ${window.plugin.mpe.data.getTitle(PJ)}`,
                label: 'Letters, digits, spaces and _ - ( ) [ ]',
                validate: (text) => window.plugin.mpe.data.checkName(PJ, text),
              });
              if (name === undefined) return undefined;
              window.plugin.mpe.action.createProject(PJ, name);
              return `Created "${name}"`;
            },
          },
          {
            type: 'boolean',
            key: `sidebar_${PJ}`,
            title: 'Show in the sidebar',
            onChange: () => window.plugin.mpe.ui.toggleSidebar(PJ),
          },
        ];
      }),
    ],
  });
};

window.plugin.mpe.setupCSS = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  // set as HTML, as jQuery did
  style.innerHTML =
    '' +
    '.mpe, .mpe *{text-align:center;box-sizing:border-box;}' +
    '.mpe .left{float:left;}' +
    '.mpe .right{float:right;}' +
    '.mpe .clear{clear:both;}' +
    '.mpe .fa, .mpe iitc-icon{line-height:1;}' +
    '.mpe h4{margin:0 0 4px;font-size:15px;font-style:italic;}' +
    '.mpe select, .mpe a{border:1px solid #ffce00;padding:1px 4px 2px;background:rgba(8,48,78,.9);min-height:23px;color:#ffce00;}' +
    '.mpe select{width:72%;margin: 0 3%;}' +
    '.mpe a{width:11%;display:flex;align-items:center;justify-content:center;}' +
    '#sidebar .mpeSidebar{}' +
    '#sidebar .mpeSidebar .mpe{width:100%;padding:3px 4px;}' +
    '#sidebar .mpeSidebar .mpe h4{display:none;}' +
    '#sidebar .mpeSidebar .mpe > .fa, #sidebar .mpeSidebar .mpe > iitc-icon{color:#ccc;width:8%;min-height:23px;margin-right:1%;display:flex;align-items:center;justify-content:center;}' +
    "#sidebar .mpeSidebar .mpe > .fa.nofa:before{content:'\0';}" +
    '#sidebar .mpeSidebar .mpe a{}' +
    '#sidebar .mpeSidebar .mpe select{width:63%;}';
  document.head.append(style);
};

const setup = function () {
  window.plugin.mpe.storage.checkStorage();
  window.plugin.mpe.setupCSS();
  window.plugin.mpe.registerOptions();
  window.plugin.mpe.ui.appendContainerInSidebar();

  window.plugin.mpe.isReady = true;
  pendingProjects.splice(0).forEach((settings) => window.plugin.mpe.setMultiProjects(settings));

  // lets plugins that ran before MPE register their projects
  window.runHooks('pluginMpeReady');
};

setup.priority = 'highest';
