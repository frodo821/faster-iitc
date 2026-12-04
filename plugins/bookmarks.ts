// @author         ZasoGD
// @name           Bookmarks for maps and portals
// @category       Controls
// @version        0.5.0
// @description    Save your favorite Maps and Portals and move the intel map with a click. Works with sync. Supports Multi-Project-Extension

import type { DialogOptions } from '../core/code/dialog';
import type { RepeatItem } from '../core/code/options';
import type { HighlightData } from '../core/code/portal_highlighter';
import type { PortalMarker } from '../core/code/portal_marker';
import type { SearchQuery, SearchResult } from '../core/code/search';
import type { PortalsListField } from './portals-list';

/* eslint-disable @typescript-eslint/no-explicit-any -- MPE and Draw Tools, which have no types here */

/** A bookmark of a map: label as HTML (escaped by escapeHtml), 'lat,lng' and zoom. */
export interface BookmarkMap {
  label: string;
  latlng: string;
  z: number;
}

/** A bookmark of a portal: label as HTML (escaped by escapeHtml), 'lat,lng'. */
export interface BookmarkPortal {
  guid: string;
  latlng: string;
  label: string;
}

/** A folder; its label is HTML, escaped by escapeHtml; state 1 when open. */
export interface BookmarkFolder<B> {
  label: string;
  state?: number;
  bkmrk: Record<string, B>;
}

/** The folders of a kind of bookmarks, by id; the bookmarks outside any folder are in the folder KEY_OTHER_BKMRK. */
export type BookmarkList<B> = Record<string, BookmarkFolder<B>>;

/** The bookmarks of a project, as stored under KEY_STORAGE. */
export interface BookmarksProject {
  maps: BookmarkList<BookmarkMap>;
  portals: BookmarkList<BookmarkPortal>;
}

export type BookmarksListType = 'maps' | 'portals';

/** The state of the box, as stored under KEY_STATUS_BOX; pos.x is the top and pos.y the left of the box. */
export interface BookmarksStatusBox {
  show: number;
  page: number;
  pos: { x: number; y: number };
}

/** A queue kept in localStorage, as JSON. */
export interface BookmarksLocalMapping {
  key: string;
  field: 'updateQueue' | 'updatingQueue';
}

/** The data of the hooks pluginBkmrksEdit and pluginBkmrksSyncEnd. */
export interface BookmarksEditEvent {
  target: string;
  action: string;
  id?: string;
  folder?: string;
  guid?: string;
}

/** Where a portal is bookmarked. */
export interface BookmarkPlace {
  id_folder: string;
  id_bookmark: string;
}

/** A folder, as the options page lists it. */
export interface BookmarksFolderItem extends RepeatItem {
  title: string;
  type: BookmarksListType;
  folderId: string;
}

export interface Bookmarks {
  (): void;
  SYNC_DELAY: number;
  KEY_OTHER_BKMRK: string;
  /** the localStorage key of the selected project; MPE changes it */
  KEY_STORAGE: string;
  DEFAULT_KEY_STORAGE: string;
  KEY_STATUS_BOX: string;
  UPDATE_QUEUE: BookmarksLocalMapping;
  UPDATING_QUEUE: BookmarksLocalMapping;
  /** the bookmarks of the selected project */
  currentProject: BookmarksProject;
  SYNC_FIELD: string;
  SYNC_KEY_DELIMITER: string;
  DELETED_MARK: string;
  DELETED_MARK_TTL: number;
  /** the map handed to sync: the lists of every project by sync key, and the time of the marks of deleted projects */
  bkmrksObj: Record<string, BookmarkList<BookmarkMap | BookmarkPortal> | number>;
  LIST_TYPES: BookmarksListType[];
  emptyList: () => BookmarkList<never>;
  statusBox: BookmarksStatusBox;
  updateQueue: Record<string, boolean>;
  updatingQueue: Record<string, boolean>;
  IDcount: number;
  enableSync: boolean;
  starLayers: Record<string, L.Marker>;
  starLayerGroup: L.LayerGroup | null;
  isSmart: boolean | undefined;
  generateID(): string;
  escapeHtml(text: string): string;
  unescapeHtml: (html: string) => string;
  escapeUnicode(str: string): string;
  saveStorage(): void;
  loadStorage(): void;
  saveStorageBox(): void;
  loadStorageBox(): void;
  upgradeToNewStorage(): void;
  createStorage(): void;
  refreshBkmrks(): void;
  /** 1 shows the box, 0 hides it, 'switch' does the other */
  switchStatusBkmrksBox(status: number | 'switch'): void;
  addBoxButton(): void;
  boxButton?: HTMLElement;
  updateBoxButton(boxShown: boolean): void;
  onPaneChanged(pane: string): void;
  switchPageBkmrksBox(elem: Element, page: number): void;
  openFolder(elem: Element): void;
  loadList(typeList: BookmarksListType): void;
  findByGuid(guid: string): BookmarkPlace | undefined;
  onPortalSelectedPending: boolean;
  onPortalSelected(): void;
  updateStarPortal(): void;
  /** of the selected portal without a guid */
  switchStarPortal(guid?: string): void;
  addPortalBookmarkByMarker(marker: PortalMarker, doPostProcess: boolean): void;
  addPortalBookmarkByGuid(guid: string, doPostProcess: boolean): void;
  /** @deprecated use addPortalBookmarkByGuid or addPortalBookmarkByMarker */
  addPortalBookmark(guid: string, latlng: string, label: string): void;
  addElement(elem: Element, type: 'map' | 'folder'): void;
  removeElement(elem: Element, type: BookmarksListType | 'folder'): void;
  deleteMode(): void;
  moveMode(): void;
  mobileSortIDb: string;
  mobileSortIDf: string;
  dialogMobileSort(type: BookmarksListType, elem: Element): void;
  mobileSort(elem: HTMLElement): void;
  onSearch(query: SearchQuery): void;
  onSearchResultSelected(result: SearchResult & { guid?: string; zoom?: number }, event: Event | { type: string }): boolean;
  sortFolder(typeList: string): void;
  sortBookmark(typeList: string): void;
  makeListsSortable(): void;
  /** @deprecated use `window.plugin.bookmarks.makeListsSortable` instead */
  jquerySortableScript(): void;
  /** @deprecated use `IITC.options.open('bookmarks')` */
  manualOpt: () => void;
  exportData: () => string;
  optExport(): void;
  importData: (text: string) => string;
  optImport: () => Promise<string | undefined>;
  optReset(): string | undefined;
  optBox(command: 'save' | 'reset'): string | undefined;
  /** scanType: 0 maps and portals, 1 maps, 2 portals */
  dialogLoadListFolders(idBox: string, clickAction: string, showOthersF: boolean, scanType: number): string;
  folders: () => BookmarksFolderItem[];
  renameFolder: (type: BookmarksListType, idFold: string) => Promise<string | undefined>;
  registerOptions: () => void;
  dialogDrawer(): void;
  draw(view: number): void;
  autoDrawOnSelect(): void;
  dialogLoadList(): string;
  delaySync: { (): void; timer?: ReturnType<typeof setTimeout> | null };
  syncNow(): void;
  getAllProjectKeys: () => string[];
  makeSyncKey: (storageKey: string, list: string) => string;
  parseSyncKey: (syncKey: string) => { storageKey: string; list: string };
  seedProject: (storageKey: string) => void;
  seedSyncMap: () => void;
  queueProject: (storageKey: string) => void;
  reconcileAfterMpeChange: (data: { data?: { namespace?: string } } | undefined) => void;
  registerFieldForSyncing: () => void;
  /** called without arguments too, after each load */
  syncCallback: (pluginName?: string, fieldName?: string, e?: unknown, fullUpdated?: boolean) => void;
  syncInitialized: (pluginName: string, fieldName: string) => void;
  storeLocal(mapping: BookmarksLocalMapping): void;
  syncBkmrks(): void;
  highlight(data: HighlightData): void;
  highlightRefresh(data: BookmarksEditEvent): void;
  addAllStars(): void;
  resetAllStars(): void;
  addStar(guid: string, latlng: L.LatLngExpression, lbl: string | undefined): void;
  editStar(data: BookmarksEditEvent): void;
  setupPortalsList(): void;
  setupContent(): void;
  htmlBkmrksBox: string;
  htmlDisabledMessage: string;
  htmlStar: string;
  htmlMoveBtn: string;
  initMPE(): void;
  setupCSS(): void;
}

declare global {
  interface IITCPlugins {
    bookmarks: Bookmarks;
  }
}

const changelog = [
  {
    version: '0.5.0',
    changes: [
      'Register with the Sync plugin regardless of plugin load order',
      'Sync every Multi Projects Extension project, not just the default one',
      'Let deleted projects propagate through sync',
      'Draw icons from the bundled font',
    ],
  },
  { version: '0.4.7', changes: ['Fix data reset issue'] },
  {
    version: '0.4.6',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.4.5',
    changes: ['Simplying API for adding a new portal', 'Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.4.4',
    changes: ['IITC.toolbox API is used to create plugin buttons'],
  },
  {
    version: '0.4.3',
    changes: ['Extracted "formatDistance" function for global use'],
  },
];

/* **********************************************************************

  HOOKS:
  - pluginBkmrksEdit: fired when a bookmarks/folder is removed, added or sorted, also when a folder is opened/closed;
  - pluginBkmrksSyncEnd: fired when the sync is finished;

********************************************************************** */

// use own namespace for plugin
window.plugin.bookmarks = function () {} as Bookmarks;

window.plugin.bookmarks.SYNC_DELAY = 5000;

window.plugin.bookmarks.KEY_OTHER_BKMRK = 'idOthers';
window.plugin.bookmarks.KEY_STORAGE = 'plugin-bookmarks';
// MPE points KEY_STORAGE at the selected project, so the default one is kept separately
window.plugin.bookmarks.DEFAULT_KEY_STORAGE = 'plugin-bookmarks';
window.plugin.bookmarks.KEY_STATUS_BOX = 'plugin-bookmarks-box';

window.plugin.bookmarks.UPDATE_QUEUE = { key: 'plugin-bookmarks-queue', field: 'updateQueue' };
window.plugin.bookmarks.UPDATING_QUEUE = { key: 'plugin-bookmarks-updating-queue', field: 'updatingQueue' };

// bookmarks of the selected project, what the rest of the plugin reads
window.plugin.bookmarks.currentProject = {} as BookmarksProject;
// every project's bookmarks, the map handed to sync: the name is also the Drive file name
window.plugin.bookmarks.SYNC_FIELD = 'bkmrksObj';
window.plugin.bookmarks.SYNC_KEY_DELIMITER = '|';
// deletion leaves this mark, so a device that still has the project drops it instead of pushing it back
window.plugin.bookmarks.DELETED_MARK = 'deleted';
// how long a mark is kept: long enough for every device to have synced at least once
window.plugin.bookmarks.DELETED_MARK_TTL = 30 * 24 * 60 * 60 * 1000;
window.plugin.bookmarks.bkmrksObj = {};
window.plugin.bookmarks.LIST_TYPES = ['portals', 'maps'];
window.plugin.bookmarks.emptyList = () => ({ [window.plugin.bookmarks.KEY_OTHER_BKMRK]: { label: 'Others', state: 1, bkmrk: {} } });
window.plugin.bookmarks.statusBox = {} as BookmarksStatusBox;
window.plugin.bookmarks.updateQueue = {};
window.plugin.bookmarks.updatingQueue = {};

window.plugin.bookmarks.IDcount = 0;

window.plugin.bookmarks.enableSync = false;

window.plugin.bookmarks.starLayers = {};
window.plugin.bookmarks.starLayerGroup = null;

window.plugin.bookmarks.isSmart = undefined;

/** *******************************************************************************************************************/

// Generate an ID for the bookmark (date time + random number)
window.plugin.bookmarks.generateID = function () {
  const d = new Date();
  let ID = d.getTime().toString() + window.plugin.bookmarks.IDcount.toString() + (Math.floor(Math.random() * 99) + 1);
  window.plugin.bookmarks.IDcount++;
  ID = 'id' + ID.toString();
  return ID;
};

// Format the string
window.plugin.bookmarks.escapeHtml = function (text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
    .replace(/\//g, '&#47;')
    .replace(/\\/g, '&#92;');
};

// the text escapeHtml was given, for labels shown as text rather than as HTML
window.plugin.bookmarks.unescapeHtml = (html) =>
  html
    .replace(/&#92;/g, '\\')
    .replace(/&#47;/g, '/')
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');

window.plugin.bookmarks.escapeUnicode = function (str) {
  let result = '';
  for (let index = 0, charCode; !isNaN((charCode = str.charCodeAt(index)));) {
    if ((charCode & 127) === charCode) {
      result += str[index];
    } else {
      result += '\\u' + ('0000' + charCode.toString(16)).slice(-4);
    }
    index++;
  }
  return result;
};

// Update the localStorage
window.plugin.bookmarks.saveStorage = function () {
  localStorage[window.plugin.bookmarks.KEY_STORAGE] = JSON.stringify(window.plugin.bookmarks.currentProject);
  // the options page lists the folders
  IITC.options.refresh('bookmarks');
};

// Load the localStorage
window.plugin.bookmarks.loadStorage = function () {
  window.plugin.bookmarks.currentProject = JSON.parse(localStorage[window.plugin.bookmarks.KEY_STORAGE]);
};

window.plugin.bookmarks.saveStorageBox = function () {
  localStorage[window.plugin.bookmarks.KEY_STATUS_BOX] = JSON.stringify(window.plugin.bookmarks.statusBox);
};

window.plugin.bookmarks.loadStorageBox = function () {
  window.plugin.bookmarks.statusBox = JSON.parse(localStorage[window.plugin.bookmarks.KEY_STATUS_BOX]);
};

window.plugin.bookmarks.upgradeToNewStorage = function () {
  if (localStorage['plugin-bookmarks-portals-data'] && localStorage['plugin-bookmarks-maps-data']) {
    const oldStor_1 = JSON.parse(localStorage['plugin-bookmarks-maps-data']);
    const oldStor_2 = JSON.parse(localStorage['plugin-bookmarks-portals-data']);

    window.plugin.bookmarks.currentProject = {} as BookmarksProject;
    window.plugin.bookmarks.currentProject.maps = oldStor_1.bkmrk_maps;
    window.plugin.bookmarks.currentProject.portals = oldStor_2.bkmrk_portals;
    window.plugin.bookmarks.saveStorage();

    localStorage.removeItem('plugin-bookmarks-maps-data');
    localStorage.removeItem('plugin-bookmarks-portals-data');
    localStorage.removeItem('plugin-bookmarks-status-box');
  }
};

window.plugin.bookmarks.createStorage = function () {
  if (!localStorage[window.plugin.bookmarks.KEY_STORAGE]) {
    window.plugin.bookmarks.currentProject = {} as BookmarksProject;
    window.plugin.bookmarks.currentProject.maps = { idOthers: { label: 'Others', state: 1, bkmrk: {} } };
    window.plugin.bookmarks.currentProject.portals = { idOthers: { label: 'Others', state: 1, bkmrk: {} } };
    window.plugin.bookmarks.saveStorage();
  }
  if (!localStorage[window.plugin.bookmarks.KEY_STATUS_BOX]) {
    window.plugin.bookmarks.statusBox = {} as BookmarksStatusBox;
    window.plugin.bookmarks.statusBox.show = 1;
    window.plugin.bookmarks.statusBox.page = 0;
    window.plugin.bookmarks.statusBox.pos = { x: 100, y: 100 };
    window.plugin.bookmarks.saveStorageBox();
  }
};

window.plugin.bookmarks.refreshBkmrks = function () {
  // makeListsSortable lets go of the sorting of the lists taken away
  $('#bkmrk_maps > ul, #bkmrk_portals > ul').remove();

  window.plugin.bookmarks.loadStorage();
  window.plugin.bookmarks.loadList('maps');
  window.plugin.bookmarks.loadList('portals');

  window.plugin.bookmarks.updateStarPortal();
  window.plugin.bookmarks.makeListsSortable();
  // the options page lists the folders
  IITC.options.refresh('bookmarks');
};

/** *************************************************************************************************************************************************************/

// Show/hide the bookmarks box
window.plugin.bookmarks.switchStatusBkmrksBox = function (status) {
  let newStatus = status;

  if (newStatus === 'switch') {
    if (window.plugin.bookmarks.statusBox.show === 1) {
      newStatus = 0;
    } else {
      newStatus = 1;
    }
  }

  const box = document.getElementById('bookmarksBox');
  if (box) box.style.height = newStatus === 1 ? 'auto' : '0';
  window.plugin.bookmarks.updateBoxButton(newStatus === 1);

  window.plugin.bookmarks.statusBox['show'] = newStatus;
  window.plugin.bookmarks.saveStorageBox();
};

window.plugin.bookmarks.addBoxButton = function () {
  const BoxButton = L.Control.extend({
    options: { position: 'topright' },
    onAdd: () => {
      const container = L.DomUtil.create('div', 'iitc-control-button iitc-bookmarks-button');
      const button = L.DomUtil.create('a', '', container);
      button.href = '#';
      button.dataset.popover = 'Show the bookmarks [v]';
      button.setAttribute('role', 'button');
      button.setAttribute('aria-label', 'Bookmarks');
      const icon = L.DomUtil.create('iitc-icon', '', button);
      icon.setAttribute('fallback', '★');
      icon.textContent = 'bookmark';
      L.DomEvent.on(button, 'click', (event) => {
        L.DomEvent.preventDefault(event);
        window.plugin.bookmarks.switchStatusBkmrksBox(1);
      });
      L.DomEvent.disableClickPropagation(container);
      window.plugin.bookmarks.boxButton = container;
      window.plugin.bookmarks.updateBoxButton(window.plugin.bookmarks.statusBox.show === 1);
      return container;
    },
  });
  new BoxButton().addTo(window.map);
};

// A hidden link ignores its access key, so the minimize button holds it while the box is open
window.plugin.bookmarks.updateBoxButton = function (boxShown) {
  const container = window.plugin.bookmarks.boxButton;
  if (!container) return;
  container.style.display = boxShown ? 'none' : '';
  container.querySelector('a')!.accessKey = boxShown ? '' : 'v';
  const minimize = document.getElementById('bookmarksMin');
  if (minimize) {
    minimize.accessKey = boxShown ? 'v' : '';
    minimize.dataset.popover = 'Minimize [v]';
  }
};

window.plugin.bookmarks.onPaneChanged = function (pane) {
  const box = document.getElementById('bookmarksBox');
  if (box) box.style.display = pane === 'plugin-bookmarks' ? '' : 'none';
};

// Switch list (maps/portals)
window.plugin.bookmarks.switchPageBkmrksBox = function (elem, page) {
  window.plugin.bookmarks.statusBox.page = page;
  window.plugin.bookmarks.saveStorageBox();

  document.querySelectorAll('h5').forEach((h5) => h5.classList.remove('current'));
  elem.classList.add('current');

  const sectList = '#' + elem.getAttribute('class')!.replace(' current', '');
  document.querySelectorAll('#bookmarksBox .bookmarkList').forEach((list) => list.classList.remove('current'));
  document.querySelectorAll(sectList).forEach((list) => list.classList.add('current'));
};

// Switch the status folder to open/close (in the localStorage)
window.plugin.bookmarks.openFolder = function (elem) {
  // the folder, and the list of the folder
  const folder = elem.parentElement?.parentElement;
  const list = folder?.parentElement?.parentElement;
  if (folder?.matches('li')) folder.classList.toggle('open');

  const typeList = (list?.matches('div') ? list.getAttribute('id')! : undefined)!.replace('bkmrk_', '') as BookmarksListType;
  const ID = (folder?.matches('li') ? folder.getAttribute('id')! : undefined)!;

  let newFlag;
  const flag = window.plugin.bookmarks.currentProject[typeList][ID]['state'];
  if (flag) {
    newFlag = 0;
  } else if (!flag) {
    newFlag = 1;
  }

  window.plugin.bookmarks.currentProject[typeList][ID]['state'] = newFlag;
  window.plugin.bookmarks.saveStorage();
  window.runHooks('pluginBkmrksEdit', { target: 'folder', action: newFlag ? 'open' : 'close', id: ID });
};

// Load the HTML bookmarks
window.plugin.bookmarks.loadList = function (typeList) {
  let element = '';
  let elementTemp = '';
  let elementExc = '';
  let returnToMap = '';
  let btn_link;

  if (window.plugin.bookmarks.isSmart) {
    returnToMap = "window.show('map');";
  }

  // For each folder
  const list: BookmarkList<BookmarkMap | BookmarkPortal> = window.plugin.bookmarks.currentProject[typeList];

  for (const idFolders in list) {
    const folders = list[idFolders];
    let active = '';

    // Create a label and a anchor for the sortable
    const folderDelete =
      '<span class="folderLabel"><a class="bookmarksRemoveFrom" onclick="window.plugin.bookmarks.removeElement(this, \'folder\');return false;" data-popover="Remove this folder" aria-label="Remove this folder"><iitc-icon fallback="X">close</iitc-icon></a>';
    const folderName =
      '<a class="bookmarksAnchor" onclick="window.plugin.bookmarks.openFolder(this);return false"><span></span>' + folders['label'] + '</a></span>'; // <span><span></span></span>';
    let folderLabel = folderDelete + folderName;

    if (folders['state']) {
      active = ' open';
    }
    if (idFolders === window.plugin.bookmarks.KEY_OTHER_BKMRK) {
      folderLabel = '';
      active = ' othersBookmarks open';
    }
    // Create a folder
    elementTemp = `<li class="bookmarkFolder${active}" id="${idFolders}">${folderLabel}<ul>`;

    // For each bookmark
    const fold = folders['bkmrk'];
    for (const idBkmrk in fold) {
      const btn_remove = `<a class="bookmarksRemoveFrom" onclick="window.plugin.bookmarks.removeElement(this, '${typeList}');return false;" data-popover="Remove from bookmarks" aria-label="Remove from bookmarks"><iitc-icon fallback="X">close</iitc-icon></a>`;

      let btn_move = '';
      if (window.plugin.bookmarks.isSmart) {
        btn_move = `<a class="bookmarksMoveIn" onclick="window.plugin.bookmarks.dialogMobileSort('${typeList}', this);return false;">=</a>`;
      }

      const bkmrk = fold[idBkmrk];
      let label = bkmrk['label'];
      const latlng = bkmrk['latlng'];

      // If it's a map
      if (typeList === 'maps') {
        if (bkmrk['label'] === '') {
          label = bkmrk['latlng'] + ' [' + (bkmrk as BookmarkMap)['z'] + ']';
        }
        btn_link = `<a class="bookmarksLink" onclick="${returnToMap}window.map.setView([${latlng}], ${(bkmrk as BookmarkMap)['z']});return false;">${label}</a>`;
      }
      // If it's a portal
      else if (typeList === 'portals') {
        const guid = (bkmrk as BookmarkPortal)['guid'];
        const bookmarks_onclick = `document.querySelectorAll('a.bookmarksLink.selected').forEach((link) => link.classList.remove('selected'));${returnToMap}IITC.portal.zoomToAndShow('${guid}', [${latlng}]);return false;`;
        btn_link = `<a class="bookmarksLink" onclick="${bookmarks_onclick}">${label}</a>`;
      }
      // Create the bookmark
      elementTemp += '<li class="bkmrk" id="' + idBkmrk + '">' + btn_remove + btn_move + btn_link + '</li>';
    }
    elementTemp += '</li></ul>';

    // Add folder 'Others' in last position
    if (idFolders !== window.plugin.bookmarks.KEY_OTHER_BKMRK) {
      element += elementTemp;
    } else {
      elementExc = elementTemp;
    }
  }
  element += elementExc;
  element = '<ul>' + element + '</ul>';

  // Append all folders and bookmarks
  document.getElementById('bkmrk_' + typeList)?.insertAdjacentHTML('beforeend', element);
};

/** *************************************************************************************************************************************************************/

window.plugin.bookmarks.findByGuid = function (guid) {
  const list = window.plugin.bookmarks.currentProject['portals'];

  for (const idFolders in list) {
    for (const idBkmrk in list[idFolders]['bkmrk']) {
      const portalGuid = list[idFolders]['bkmrk'][idBkmrk]['guid'];
      if (guid === portalGuid) {
        return { id_folder: idFolders, id_bookmark: idBkmrk };
      }
    }
  }
};

// Append a 'star' flag in sidebar.
window.plugin.bookmarks.onPortalSelectedPending = false;
window.plugin.bookmarks.onPortalSelected = function () {
  document.querySelectorAll('.bkmrksStar').forEach((star) => star.remove());

  if (window.selectedPortal === null) return;

  if (!window.plugin.bookmarks.onPortalSelectedPending) {
    window.plugin.bookmarks.onPortalSelectedPending = true;

    setTimeout(function () {
      // the sidebar is constructed after firing the hook
      window.plugin.bookmarks.onPortalSelectedPending = false;

      document.querySelectorAll('.bkmrksStar').forEach((star) => star.remove());

      if (typeof Storage === 'undefined') {
        document
          .querySelectorAll('#portaldetails > .imgpreview')
          .forEach((preview) => preview.insertAdjacentHTML('afterend', window.plugin.bookmarks.htmlDisabledMessage));
        return;
      }

      // Prepend a star to mobile status-bar
      if (window.plugin.bookmarks.isSmart) {
        document.getElementById('updatestatus')?.insertAdjacentHTML('afterbegin', window.plugin.bookmarks.htmlStar);
        document.querySelectorAll('#updatestatus .bkmrksStar').forEach((star) => star.removeAttribute('data-popover'));
      }

      document.querySelectorAll('#portaldetails > h3.title').forEach((title) => title.insertAdjacentHTML('afterbegin', window.plugin.bookmarks.htmlStar));
      window.plugin.bookmarks.updateStarPortal();
    }, 0);
  }
};

// Update the status of the star (when a portal is selected from the map/bookmarks-list)
window.plugin.bookmarks.updateStarPortal = function () {
  const guid = window.selectedPortal;
  document.querySelectorAll('.bkmrksStar').forEach((star) => star.classList.remove('favorite'));
  document.querySelectorAll('.bkmrk a.bookmarksLink.selected').forEach((link) => link.classList.remove('selected'));

  // If current portal is into bookmarks: select bookmark portal from portals list and select the star
  if (guid && localStorage[window.plugin.bookmarks.KEY_STORAGE].search(guid) !== -1) {
    const bkmrkData = window.plugin.bookmarks.findByGuid(guid);
    if (bkmrkData) {
      document.querySelectorAll('.bkmrk#' + bkmrkData['id_bookmark'] + ' a.bookmarksLink').forEach((link) => link.classList.add('selected'));
      document.querySelectorAll('.bkmrksStar').forEach((star) => star.classList.add('favorite'));
    }
  }
};

// Switch the status of the star
window.plugin.bookmarks.switchStarPortal = function (guid) {
  if (guid === undefined) guid = window.selectedPortal as string;

  // If portal is saved in bookmarks: Remove this bookmark
  const bkmrkData = window.plugin.bookmarks.findByGuid(guid);
  if (bkmrkData) {
    const list = window.plugin.bookmarks.currentProject['portals'];
    delete list[bkmrkData['id_folder']]['bkmrk'][bkmrkData['id_bookmark']];
    document.querySelectorAll('.bkmrk#' + bkmrkData['id_bookmark'] + '').forEach((item) => item.remove());

    window.plugin.bookmarks.saveStorage();
    window.plugin.bookmarks.updateStarPortal();

    window.runHooks('pluginBkmrksEdit', { target: 'portal', action: 'remove', folder: bkmrkData['id_folder'], id: bkmrkData['id_bookmark'], guid: guid });
    console.log('BOOKMARKS: removed portal (' + bkmrkData['id_bookmark'] + ' situated in ' + bkmrkData['id_folder'] + ' folder)');
  }
  // If portal isn't saved in bookmarks: Add this bookmark
  else {
    window.plugin.bookmarks.addPortalBookmarkByGuid(guid, true);
  }
};

/**
 * Adds a portal to the default bookmark folder.
 *
 * @param {L.circleMarker} marker - As enhanced when added to
 * window.portals.
 * @param {boolean} doPostProcess - Whether additional post-processing
 * should be done after the bookmark was added.  E.g., saving to local
 * storage, refreshing the widget, and running hooks.  If part of a batch
 * update, this should probably be false.
 */
window.plugin.bookmarks.addPortalBookmarkByMarker = function (marker, doPostProcess) {
  const guid = marker.options.guid;
  const label = marker.options.data.title!;
  const ll = marker.getLatLng();
  const latlng = `${ll.lat},${ll.lng}`;
  const ID = window.plugin.bookmarks.generateID();

  window.plugin.bookmarks.currentProject['portals'][window.plugin.bookmarks.KEY_OTHER_BKMRK]['bkmrk'][ID] = {
    guid: guid,
    latlng: latlng,
    label: label,
  };

  if (doPostProcess) {
    window.plugin.bookmarks.saveStorage();
    window.plugin.bookmarks.refreshBkmrks();
    window.runHooks('pluginBkmrksEdit', {
      target: 'portal',
      action: 'add',
      id: ID,
      guid: guid,
    });
    console.log(`BOOKMARKS: added portal ${ID}`);
  }
};

/**
 * Adds a portal to the default bookmark folder.
 *
 * @param {string} guid - The GUID of the portal.
 * @param {boolean} doPostProcess - Whether additional post processing
 * should be done after the bookmark was added.  E.g., saving to local
 * storage, refreshing the widget, and running hooks.  If part of a batch
 * update, this should probably be false.
 * @throws {Error} - If guid does not exist in window.portals.
 */
window.plugin.bookmarks.addPortalBookmarkByGuid = function (guid, doPostProcess) {
  const marker = window.portals[guid];
  if (marker) {
    window.plugin.bookmarks.addPortalBookmarkByMarker(marker, doPostProcess);
  } else {
    throw new Error(`Could not find portal information for guid "${guid}"`);
  }
};

/**
 * Adds a portal to the default bookmark folder.
 *
 * The window.plugin.bookmarks.addPortalBookmarkBy{Guid,Marker}() functions
 * should be used for new code.
 *
 * @deprecated
 * @param {string} guid - The GUID of the portal.
 * @param {string} latlng - 'lat,lng' for the portal.
 * @param {string} label - The title of the portal.  Typically this is the
 * same value as the options.data.title property from the appropriate
 * window.portals entry, though nothing enforces this.
 */
window.plugin.bookmarks.addPortalBookmark = function (guid, latlng, label) {
  const ID = window.plugin.bookmarks.generateID();

  // Add bookmark in the localStorage
  window.plugin.bookmarks.currentProject['portals'][window.plugin.bookmarks.KEY_OTHER_BKMRK]['bkmrk'][ID] = { guid: guid, latlng: latlng, label: label };

  window.plugin.bookmarks.saveStorage();
  window.plugin.bookmarks.refreshBkmrks();
  window.runHooks('pluginBkmrksEdit', { target: 'portal', action: 'add', id: ID, guid: guid });
  console.log('BOOKMARKS: added portal ' + ID);
};

// Add BOOKMARK/FOLDER
window.plugin.bookmarks.addElement = function (elem, type) {
  const ID = window.plugin.bookmarks.generateID();
  const list = elem.parentElement?.parentElement;
  const typeList = list?.matches('div') ? list.getAttribute('id')! : undefined;

  // Get the label | Convert some characters | Set the input (empty)
  const input = `#${typeList} .addForm input`;
  const inputs = document.querySelectorAll<HTMLInputElement>(input);
  let label = inputs[0]?.value;
  label = window.plugin.bookmarks.escapeHtml(label);
  inputs.forEach((field) => (field.value = ''));

  // Add a map
  if (type === 'map') {
    // Get the coordinates and zoom
    const c = window.map.getCenter();
    const lat = Math.round(c.lat * 1e6) / 1e6;
    const lng = Math.round(c.lng * 1e6) / 1e6;
    const latlng = lat + ',' + lng;
    const zoom = parseInt(window.map.getZoom() as unknown as string);
    // Add bookmark in the localStorage
    window.plugin.bookmarks.currentProject['maps'][window.plugin.bookmarks.KEY_OTHER_BKMRK]['bkmrk'][ID] = { label: label, latlng: latlng, z: zoom };
  } else {
    if (label === '') {
      label = 'Folder';
    }
    const short_type = typeList!.replace('bkmrk_', '') as BookmarksListType;
    // Add new folder in the localStorage
    window.plugin.bookmarks.currentProject[short_type][ID] = { label: label, state: 1, bkmrk: {} };
  }
  window.plugin.bookmarks.saveStorage();
  window.plugin.bookmarks.refreshBkmrks();
  window.runHooks('pluginBkmrksEdit', { target: type, action: 'add', id: ID });
  console.log('BOOKMARKS: added ' + type + ' ' + ID);
};

// Remove BOOKMARK/FOLDER
window.plugin.bookmarks.removeElement = function (elem, type) {
  if (type === 'maps' || type === 'portals') {
    // the bookmark, its folder and the list of the folder
    const item = elem.parentElement;
    const folder = item?.parentElement?.parentElement;
    const list = folder?.parentElement?.parentElement;
    const typeList = (list?.matches('div') ? list.getAttribute('id')! : undefined)!.replace('bkmrk_', '') as BookmarksListType;
    const ID = (item?.matches('li') ? item.getAttribute('id')! : undefined)!;
    const IDfold = (folder?.matches('li') ? folder.getAttribute('id')! : undefined)!;
    const guid = (window.plugin.bookmarks.currentProject[typeList][IDfold]['bkmrk'][ID] as BookmarkPortal).guid;

    delete window.plugin.bookmarks.currentProject[typeList][IDfold]['bkmrk'][ID];
    if (item?.matches('li')) item.remove();

    if (type === 'portals') {
      window.plugin.bookmarks.updateStarPortal();
      window.plugin.bookmarks.saveStorage();

      window.runHooks('pluginBkmrksEdit', { target: 'portal', action: 'remove', folder: IDfold, id: ID, guid: guid });
      console.log('BOOKMARKS: removed portal (' + ID + ' situated in ' + IDfold + ' folder)');
    } else {
      window.plugin.bookmarks.saveStorage();
      window.runHooks('pluginBkmrksEdit', { target: 'map', action: 'remove', id: ID });
      console.log('BOOKMARKS: removed map ' + ID);
    }
  } else if (type === 'folder') {
    const folder = elem.parentElement?.parentElement;
    const list = folder?.parentElement?.parentElement;
    const typeList = (list?.matches('div') ? list.getAttribute('id')! : undefined)!.replace('bkmrk_', '') as BookmarksListType;
    const ID = (folder?.matches('li') ? folder.getAttribute('id')! : undefined)!;

    delete window.plugin.bookmarks.currentProject[typeList][ID];
    $(elem).parent().parent('li').remove();
    window.plugin.bookmarks.saveStorage();
    window.plugin.bookmarks.updateStarPortal();
    window.runHooks('pluginBkmrksEdit', { target: 'folder', action: 'remove', id: ID });
    console.log('BOOKMARKS: removed folder ' + ID);
  }
};

window.plugin.bookmarks.deleteMode = function () {
  const box = document.getElementById('bookmarksBox');
  box?.classList.remove('moveMode');
  box?.classList.toggle('deleteMode');
};

window.plugin.bookmarks.moveMode = function () {
  const box = document.getElementById('bookmarksBox');
  box?.classList.remove('deleteMode');
  box?.classList.toggle('moveMode');
};

window.plugin.bookmarks.mobileSortIDb = '';
window.plugin.bookmarks.mobileSortIDf = '';
window.plugin.bookmarks.dialogMobileSort = function (type, elem) {
  // the bookmark, the list of its folder, and the folder
  const item = elem.parentElement?.matches('li.bkmrk') ? elem.parentElement : undefined;
  const list = item?.parentElement?.matches('ul') ? item.parentElement : undefined;
  const folder = list?.parentElement?.matches('li.bookmarkFolder') ? list.parentElement : undefined;
  window.plugin.bookmarks.mobileSortIDb = item?.getAttribute('id') ?? (undefined as unknown as string);
  window.plugin.bookmarks.mobileSortIDf = folder?.getAttribute('id') ?? (undefined as unknown as string);

  let scanType: BookmarksListType | number = type;
  if (scanType === 'maps') {
    scanType = 1;
  } else if (scanType === 'portals') {
    scanType = 2;
  }

  window.dialog({
    html: window.plugin.bookmarks.dialogLoadListFolders('bookmarksDialogMobileSort', 'window.plugin.bookmarks.mobileSort', true, scanType as number),
    dialogClass: 'ui-dialog-bkmrksSet-copy',
    id: 'plugin-bookmarks-move-bookmark',
    title: 'Bookmarks - Move Bookmark',
  });
};

window.plugin.bookmarks.mobileSort = function (elem) {
  const type = elem.dataset.type as BookmarksListType;
  const idBkmrk = window.plugin.bookmarks.mobileSortIDb;
  const newFold = elem.dataset.id!;
  const oldFold = window.plugin.bookmarks.mobileSortIDf;

  const Bkmrk = window.plugin.bookmarks.currentProject[type][oldFold].bkmrk[idBkmrk];

  delete window.plugin.bookmarks.currentProject[type][oldFold].bkmrk[idBkmrk];

  (window.plugin.bookmarks.currentProject[type][newFold].bkmrk as Record<string, BookmarkMap | BookmarkPortal>)[idBkmrk] = Bkmrk;

  window.plugin.bookmarks.saveStorage();
  window.plugin.bookmarks.refreshBkmrks();
  window.runHooks('pluginBkmrksEdit', { target: 'bookmarks', action: 'sort' });
  window.plugin.bookmarks.mobileSortIDf = newFold;
  console.log(`Move Bookmarks ${type} ID:${idBkmrk} from folder ID:${oldFold} to folder ID:${newFold}`);
};

window.plugin.bookmarks.onSearch = function (query) {
  const term = query.term.toLowerCase();

  for (const id in window.plugin.bookmarks.currentProject.maps) {
    const folder = window.plugin.bookmarks.currentProject.maps[id];
    for (const id in folder.bkmrk) {
      const bookmark = folder.bkmrk[id];
      if (bookmark.label.toLowerCase().indexOf(term) === -1) continue;

      query.addResult({
        title: window.escapeHtmlSpecialChars(bookmark.label),
        description: `Map in folder "${window.escapeHtmlSpecialChars(folder.label)}"`,
        icon: '@include_img:images/icon-bookmark-map.png@',
        // the coordinates as text, as ever
        position: new L.LatLng(...(bookmark.latlng.split(',') as unknown as [number, number])),
        zoom: bookmark.z,
        onSelected: window.plugin.bookmarks.onSearchResultSelected,
      } as SearchResult);
    }
  }

  for (const id in window.plugin.bookmarks.currentProject.portals) {
    const folder = window.plugin.bookmarks.currentProject.portals[id];
    for (const id in folder.bkmrk) {
      const bookmark = folder.bkmrk[id];
      if (bookmark.label.toLowerCase().indexOf(term) === -1) continue;

      query.addResult({
        title: window.escapeHtmlSpecialChars(bookmark.label),
        description: `Bookmark in folder "${window.escapeHtmlSpecialChars(folder.label)}"`,
        icon: '@include_img:images/icon-bookmark.png@',
        position: new L.LatLng(...(bookmark.latlng.split(',') as unknown as [number, number])),
        guid: bookmark.guid,
        onSelected: window.plugin.bookmarks.onSearchResultSelected,
      } as SearchResult);
    }
  }
};

window.plugin.bookmarks.onSearchResultSelected = function (result, event) {
  if (result.guid) {
    // portal
    const guid = result.guid;
    if (event.type === 'dblclick') IITC.portal.zoomToAndShow(guid, result.position!);
    else if (window.portals[guid]) IITC.portal.display.renderDetails(guid);
    else IITC.portal.selectByLatLng(result.position!);
  } else if (result.zoom) {
    // map
    window.map.setView(result.position!, result.zoom);
  }
  return true; // prevent default behavior
};

/** *************************************************************************************************************************************************************/

// Saved the new sort of the folders (in the localStorage)
window.plugin.bookmarks.sortFolder = function (typeList) {
  const keyType = typeList.replace('bkmrk_', '') as BookmarksListType;

  const newArr: BookmarkList<any> = {};
  document.querySelectorAll(`#${typeList} li.bookmarkFolder`).forEach(function (folder) {
    const idFold = folder.getAttribute('id')!;
    newArr[idFold] = window.plugin.bookmarks.currentProject[keyType][idFold];
  });
  window.plugin.bookmarks.currentProject[keyType] = newArr;
  window.plugin.bookmarks.saveStorage();

  window.runHooks('pluginBkmrksEdit', { target: 'folder', action: 'sort' });
  console.log('BOOKMARKS: sorted folder');
};

// Saved the new sort of the bookmarks (in the localStorage)
window.plugin.bookmarks.sortBookmark = function (typeList) {
  const keyType = typeList.replace('bkmrk_', '') as BookmarksListType;
  const newArr: BookmarkList<any> = {};

  document.querySelectorAll(`#${typeList} li.bookmarkFolder`).forEach(function (folder) {
    const idFold = folder.getAttribute('id')!;
    newArr[idFold] = window.plugin.bookmarks.currentProject[keyType][idFold];
    newArr[idFold].bkmrk = {};
  });

  document.querySelectorAll(`#${typeList} li.bkmrk`).forEach(function (item) {
    window.plugin.bookmarks.loadStorage();

    const folder = item.parentElement?.parentElement;
    const idFold = (folder?.matches('li') ? folder.getAttribute('id')! : undefined)!;
    const id = item.getAttribute('id')!;

    const list: BookmarkList<any> = window.plugin.bookmarks.currentProject[keyType];
    for (const idFoldersOrigin in list) {
      for (const idBkmrk in list[idFoldersOrigin]['bkmrk']) {
        if (idBkmrk === id) {
          newArr[idFold].bkmrk[id] = window.plugin.bookmarks.currentProject[keyType][idFoldersOrigin].bkmrk[id];
        }
      }
    }
  });
  window.plugin.bookmarks.currentProject[keyType] = newArr;
  window.plugin.bookmarks.saveStorage();
  window.runHooks('pluginBkmrksEdit', { target: 'bookmarks', action: 'sort' });
  console.log('BOOKMARKS: sorted bookmark (portal/map)');
};

// the sortable lists of the folders drawn last
let sortables: Sortable[] = [];

/**
 * Lets the folders, and the bookmarks within and between them, be put in order by dragging
 */
window.plugin.bookmarks.makeListsSortable = function () {
  for (const sortable of sortables) sortable.destroy();
  sortables = [];
  // on a touch screen an item is pressed for a while before it moves, so that the list still scrolls
  const options: SortableOptions = { ghostClass: 'sortable-placeholder', animation: 100, delay: 200, delayOnTouchOnly: true };

  for (const list of document.querySelectorAll<HTMLElement>('.bookmarkList')) {
    const folders = list.querySelector<HTMLElement>(':scope > ul');
    if (!folders) continue;
    sortables.push(
      new Sortable(folders, {
        ...options,
        draggable: 'li.bookmarkFolder:not(.othersBookmarks)',
        handle: '.bookmarksAnchor',
        onUpdate: () => window.plugin.bookmarks.sortFolder(list.id),
      })
    );

    for (const bookmarks of folders.querySelectorAll<HTMLElement>(':scope > li > ul')) {
      sortables.push(
        new Sortable(bookmarks, {
          ...options,
          group: list.id,
          draggable: 'li.bkmrk',
          handle: '.bookmarksLink',
          onEnd: (evt) => {
            if (evt.from !== evt.to || evt.oldIndex !== evt.newIndex) window.plugin.bookmarks.sortBookmark(list.id);
          },
        })
      );
    }
  }
};

/**
 * @deprecated use `window.plugin.bookmarks.makeListsSortable` instead
 */
window.plugin.bookmarks.jquerySortableScript = window.plugin.bookmarks.makeListsSortable;

/** ************************************************************************************************************************************************************/
/** OPTIONS ****************************************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
/**
 * Opens the plugin's page of the options window, which replaces the options dialog
 *
 * @deprecated use `IITC.options.open('bookmarks')` instead
 */
window.plugin.bookmarks.manualOpt = () => IITC.options.open('bookmarks');

// the stored bookmarks, with characters beyond ASCII escaped, for an export
window.plugin.bookmarks.exportData = () => window.plugin.bookmarks.escapeUnicode(localStorage.getItem(window.plugin.bookmarks.KEY_STORAGE)!);

window.plugin.bookmarks.optExport = function () {
  IITC.utils.exportFile(window.plugin.bookmarks.exportData(), 'IITC-bookmarks.json', 'application/json');
};

/**
 * Replaces all bookmarks with exported ones
 *
 * @param {string} text - Bookmarks as exported
 * @returns {string} What was imported
 * @throws {Error} When the text is not bookmarks
 */
window.plugin.bookmarks.importData = (text) => {
  let data;
  try {
    data = JSON.parse(text); // try to parse JSON first
  } catch (e) {
    console.warn('BOOKMARKS: failed to import data: ' + e);
    throw new Error('These are not bookmarks');
  }
  // stored as is, so anything else would break the plugin on the next load
  const isList = (list: unknown) => list !== null && typeof list === 'object' && !Array.isArray(list);
  if (!isList(data) || !isList(data.maps) || !isList(data.portals)) throw new Error('These are not bookmarks');
  localStorage.setItem(window.plugin.bookmarks.KEY_STORAGE, text);
  window.plugin.bookmarks.refreshBkmrks();
  window.runHooks('pluginBkmrksEdit', { target: 'all', action: 'import' });
  console.log('BOOKMARKS: reset and imported bookmarks');
  return 'Imported bookmarks';
};

/**
 * Lets the user pick a file of bookmarks, which replace all bookmarks
 *
 * @returns {Promise<string|undefined>} What was imported, undefined when no file was picked
 */
window.plugin.bookmarks.optImport = async () => {
  const [file] = await IITC.utils.importFile({ accept: 'application/json' });
  return file ? window.plugin.bookmarks.importData(file.text) : undefined;
};

window.plugin.bookmarks.optReset = function () {
  const promptAction = (confirm as (message: string, value: string) => boolean)('All bookmarks will be deleted. Are you sure?', '');
  if (promptAction) {
    delete localStorage[window.plugin.bookmarks.KEY_STORAGE];
    window.plugin.bookmarks.createStorage();
    window.plugin.bookmarks.loadStorage();
    window.plugin.bookmarks.refreshBkmrks();
    window.runHooks('pluginBkmrksEdit', { target: 'all', action: 'reset' });
    console.log('BOOKMARKS: reset all bookmarks');
    return 'Deleted all bookmarks';
  }
  return undefined;
};

// keeps or resets the position of the bookmarks box; the box is on the desktop only
window.plugin.bookmarks.optBox = function (command) {
  if (!window.isApp) {
    switch (command) {
      case 'save': {
        const box = document.getElementById('bookmarksBox');
        const boxX = parseInt(box ? getComputedStyle(box).top : (undefined as unknown as string));
        const boxY = parseInt(box ? getComputedStyle(box).left : (undefined as unknown as string));
        window.plugin.bookmarks.statusBox.pos = { x: boxX, y: boxY };
        window.plugin.bookmarks.saveStorageBox();
        return 'Position saved';
      }
      case 'reset': {
        const box = document.getElementById('bookmarksBox');
        if (box) {
          box.style.top = '100px';
          box.style.left = '100px';
        }
        window.plugin.bookmarks.optBox('save');
        return 'Position reset';
      }
    }
  } else {
    throw new Error('Only on IITC for desktop');
  }
  return undefined;
};

window.plugin.bookmarks.dialogLoadListFolders = function (idBox, clickAction, showOthersF, scanType /* 0 = maps&portals; 1 = maps; 2 = portals*/) {
  const list = JSON.parse(localStorage[window.plugin.bookmarks.KEY_STORAGE]);
  let listHTML = '';
  let foldHTML = '';
  let elemGenericFolder = '';

  // For each type and folder
  for (const type in list) {
    if (scanType === 0 || (scanType === 1 && type === 'maps') || (scanType === 2 && type === 'portals')) {
      listHTML += '<h3>' + type + ':</h3>';

      for (const idFolders in list[type]) {
        const label = list[type][idFolders]['label'];

        // Create a folder
        foldHTML = `<div class="bookmarkFolder" id="${idFolders}" data-type="${type}" data-id="${idFolders}" onclick="${clickAction}(this);return false;">${label}</div>`;

        if (idFolders !== window.plugin.bookmarks.KEY_OTHER_BKMRK) {
          listHTML += foldHTML;
        } else {
          if (showOthersF === true) {
            elemGenericFolder = foldHTML;
          }
        }
      }
    }
    listHTML += elemGenericFolder;
    elemGenericFolder = '';
  }

  // Append all folders
  const r = `<div class="bookmarksDialog" id="${idBox}">${listHTML}</div>`;
  return r;
};

// the folders of both kinds of bookmarks, except the folder of the bookmarks outside any folder
window.plugin.bookmarks.folders = () =>
  ['maps', 'portals'].flatMap((type) =>
    Object.entries((window.plugin.bookmarks.currentProject?.[type as BookmarksListType] ?? {}) as BookmarkList<unknown>)
      .filter(([id]) => id !== window.plugin.bookmarks.KEY_OTHER_BKMRK)
      // labels are stored escaped for the bookmarks box, which shows them as HTML
      .map(([id, folder]) => ({
        id: `${type}/${id}`,
        title: `${window.plugin.bookmarks.unescapeHtml(folder.label)} (${type})`,
        type: type as BookmarksListType,
        folderId: id,
      }))
  );

/**
 * Asks for a new name of a folder in a dialog that shows the current one, and renames it
 *
 * @param {string} type - 'maps' or 'portals'
 * @param {string} idFold - Folder id
 * @returns {Promise<string|undefined>} What was done, undefined when no name was given
 */
window.plugin.bookmarks.renameFolder = async (type, idFold) => {
  const folder = window.plugin.bookmarks.currentProject[type][idFold];
  const name = await IITC.utils.promptText({ title: 'Rename folder', value: window.plugin.bookmarks.unescapeHtml(folder.label) });
  if (name === undefined) return undefined;

  folder.label = window.plugin.bookmarks.escapeHtml(name);
  window.plugin.bookmarks.saveStorage();
  window.plugin.bookmarks.refreshBkmrks();
  window.runHooks('pluginBkmrksEdit', { target: 'all', action: 'import' });

  console.log('BOOKMARKS: renamed bookmarks folder');
  return 'Renamed';
};

window.plugin.bookmarks.registerOptions = () => {
  IITC.options.register('bookmarks', {
    title: 'Bookmarks',
    shortcut: { label: 'Bookmarks Opt' },
    blocks: [
      {
        type: 'export',
        title: 'Export bookmarks',
        description: 'Bookmarks and folders, as text or a file',
        data: () => window.plugin.bookmarks.exportData(),
        filename: 'IITC-bookmarks.json',
        dataType: 'application/json',
      },
      {
        type: 'import',
        title: 'Import bookmarks',
        description: 'From text or a file; replaces all bookmarks',
        onData: (text) => window.plugin.bookmarks.importData(text),
        accept: 'application/json',
      },
      { type: 'heading', title: 'Folders' },
      {
        type: 'text',
        text: 'No folders yet. Add one with + Folder in the bookmarks',
        visible: () => !window.plugin.bookmarks.folders().length,
      },
      {
        type: 'repeat',
        over: () => window.plugin.bookmarks.folders(),
        blocks: [{ type: 'action', title: 'Rename', action: (folder?: RepeatItem) => window.plugin.bookmarks.renameFolder(folder!.type, folder!.folderId) }],
      },
      { type: 'heading', title: 'Bookmarks box', visible: () => !window.isApp },
      {
        type: 'action',
        title: 'Box position',
        description: 'Keeps the box where it is now',
        button: 'Save',
        visible: () => !window.isApp,
        action: () => window.plugin.bookmarks.optBox('save'),
      },
      {
        type: 'action',
        title: 'Default box position',
        description: 'Moves the box back to the top left corner',
        button: 'Reset',
        visible: () => !window.isApp,
        action: () => window.plugin.bookmarks.optBox('reset'),
      },
      { type: 'heading', title: 'Danger zone' },
      {
        type: 'action',
        title: 'Delete all bookmarks',
        description: 'Bookmarks and folders; asks before deleting, cannot be undone',
        button: 'Delete',
        action: () => window.plugin.bookmarks.optReset(),
      },
    ],
  });
};

/** ************************************************************************************************************************************************************/
/** AUTO DRAW **************************************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
window.plugin.bookmarks.dialogDrawer = function () {
  window.dialog({
    // jQuery calls it for the content
    html: window.plugin.bookmarks.dialogLoadList as unknown as DialogOptions['html'],
    dialogClass: 'ui-dialog-autodrawer',
    id: 'plugin-bookmarks-move-bookmark',
    title: 'Bookmarks - Auto Draw',
    buttons: {
      DRAW: function () {
        window.plugin.bookmarks.draw(0);
      },
      'DRAW&VIEW': function () {
        window.plugin.bookmarks.draw(1);
      },
    },
  });
  window.plugin.bookmarks.autoDrawOnSelect();
};

window.plugin.bookmarks.draw = function (view) {
  const latlngs: [number, number][] = [];
  document.querySelectorAll('#bkmrksAutoDrawer a.bkmrk.selected').forEach(function (link, i) {
    // as jQuery's data() reads it: JSON if it parses
    let tt = link.getAttribute('data-latlng');
    try {
      tt = JSON.parse(tt!);
    } catch {
      // the text
    }
    latlngs[i] = tt as unknown as [number, number];
  });

  if (latlngs.length >= 2 && latlngs.length <= 3) {
    // TODO: add an API to draw-tools rather than assuming things about its internals

    let layer, layerType;
    if (latlngs.length === 2) {
      // geodesic layers of Leaflet.Geodesic, which has no types here
      layer = (L as any).geodesicPolyline(latlngs, window.plugin.drawTools.lineOptions);
      layerType = 'polyline';
    } else {
      layer = (L as any).geodesicPolygon(latlngs, window.plugin.drawTools.polygonOptions);
      layerType = 'polygon';
    }

    window.map.fire('draw:created', {
      layer: layer,
      layerType: layerType,
    });

    if ((document.getElementById('bkmrkClearSelection') as HTMLInputElement | null)?.checked) {
      document.querySelectorAll('#bkmrksAutoDrawer a.bkmrk.selected').forEach((link) => link.classList.remove('selected'));
    }

    if (window.plugin.bookmarks.isSmart) {
      window.show('map');
    }

    // Shown the layer if it is hidden
    if (!window.map.hasLayer(window.plugin.drawTools.drawnItems)) {
      window.map.addLayer(window.plugin.drawTools.drawnItems);
    }

    if (view) {
      window.map.fitBounds(layer.getBounds());
    }
  }
};

window.plugin.bookmarks.autoDrawOnSelect = function () {
  const latlngs: [number, number][] = [];
  document.querySelectorAll('#bkmrksAutoDrawer a.bkmrk.selected').forEach(function (link, i) {
    // as jQuery's data() reads it: JSON if it parses
    let tt = link.getAttribute('data-latlng');
    try {
      tt = JSON.parse(tt!);
    } catch {
      // the text
    }
    latlngs[i] = tt as unknown as [number, number];
  });

  let text = 'You must select 2 or 3 portals!';
  let color = 'red';

  function distanceElement(distance: number) {
    const text = window.formatDistance(distance);
    return distance >= 200000 ? '<em data-popover="Long distance link" class="help longdistance">' + text + '</em>' : text;
  }

  if (latlngs.length === 2) {
    const distance = new L.LatLng(...latlngs[0]).distanceTo(latlngs[1]);
    text = 'Distance between portals: ' + distanceElement(distance);
    color = '';
  } else if (latlngs.length === 3) {
    const distances = latlngs.map(function (ll1, i, latlngs) {
      const ll2 = latlngs[(i + 1) % 3];
      return distanceElement(new L.LatLng(...ll1).distanceTo(ll2));
    });
    text = 'Distances: ' + distances.join(', ');
    color = '';
  }

  document.querySelectorAll<HTMLElement>('#bkmrksAutoDrawer p').forEach((p) => {
    p.innerHTML = text;
    p.style.color = color;
  });
};

window.plugin.bookmarks.dialogLoadList = function () {
  // on its own, as the build fills it in only there; esbuild would join the strings
  const homepage = '@url_homepage@';
  let r = 'The "<a href="' + homepage + '" target="_BLANK"><strong>Draw Tools</strong></a>" plugin is required.</span>';

  if (!(window.plugin as Partial<IITCPlugins>).bookmarks || !window.plugin.drawTools) {
    // all buttons but the first
    document.querySelectorAll<HTMLElement>('.ui-dialog-autodrawer .ui-dialog-buttonset .ui-button').forEach((button, i) => {
      if (i > 0) button.style.display = 'none';
    });
  } else {
    const portalsList = JSON.parse(localStorage[window.plugin.bookmarks.KEY_STORAGE]);
    let element = '';
    let elementTemp = '';
    let elemGenericFolder = '';

    // For each folder
    const list = portalsList.portals;
    for (const idFolders in list) {
      const folders = list[idFolders];

      // Create a label and a anchor for the sortable; the stylesheet hides the bookmarks, which jQuery's toggle() showed
      // as blocks, and hid again
      const folderLabel =
        `<a class="folderLabel" onclick="for (const div of this.parentNode.children) if (div !== this && div.tagName === 'DIV') ` +
        `div.style.display = div.style.display === 'none' || (!div.style.display && getComputedStyle(div).display === 'none') ? 'block' : 'none';` +
        `return false;">${folders['label']}</a>`;

      // Create a folder
      elementTemp = `<div class="bookmarkFolder" id="${idFolders}">${folderLabel}<div>`;

      // For each bookmark
      const fold = folders['bkmrk'];
      for (const idBkmrk in fold) {
        const bkmrk = fold[idBkmrk];
        const label = bkmrk['label'];
        const latlng = bkmrk['latlng'];

        // Create the bookmark
        elementTemp += `<a class="bkmrk" id="${idBkmrk}" onclick="this.classList.toggle('selected');return false" data-latlng="[${latlng}]">${label}</a>`;
      }
      elementTemp += '</div></div>';

      if (idFolders !== window.plugin.bookmarks.KEY_OTHER_BKMRK) {
        element += elementTemp;
      } else {
        elemGenericFolder += elementTemp;
      }
    }
    element += elemGenericFolder;

    // Append all folders and bookmarks
    r =
      '<div id="bkmrksAutoDrawer">' +
      '<label style="margin-bottom: 9px; display: block;">' +
      '<input style="vertical-align: middle;" type="checkbox" id="bkmrkClearSelection" checked>' +
      ' Clear selection after drawing</label>' +
      '<p style="margin-bottom:9px;color:red">You must select 2 or 3 portals!</p>' +
      '<div onclick="window.plugin.bookmarks.autoDrawOnSelect();return false;">' +
      element +
      '</div>' +
      '</div>';
  }
  return r;
};

/** ************************************************************************************************************************************************************/
/** SYNC *******************************************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
// Delay the syncing to group a few updates in a single request
window.plugin.bookmarks.delaySync = function () {
  if (!window.plugin.bookmarks.enableSync) return;
  clearTimeout(window.plugin.bookmarks.delaySync.timer as ReturnType<typeof setTimeout> | undefined);
  window.plugin.bookmarks.delaySync.timer = setTimeout(function () {
    window.plugin.bookmarks.delaySync.timer = null;
    window.plugin.bookmarks.syncNow();
  }, window.plugin.bookmarks.SYNC_DELAY);
};

// Store the updateQueue in updatingQueue and upload
window.plugin.bookmarks.syncNow = function () {
  if (!window.plugin.bookmarks.enableSync) return;
  Object.assign(window.plugin.bookmarks.updatingQueue, window.plugin.bookmarks.updateQueue);
  window.plugin.bookmarks.updateQueue = {};
  window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATING_QUEUE);
  window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATE_QUEUE);

  window.plugin.sync.updateMap('bookmarks', window.plugin.bookmarks.SYNC_FIELD, Object.keys(window.plugin.bookmarks.updatingQueue));
};

// localStorage keys holding bookmarks: the default project plus any MPE projects
window.plugin.bookmarks.getAllProjectKeys = () => {
  const keys = [window.plugin.bookmarks.DEFAULT_KEY_STORAGE];
  keys.push(...(window.plugin.mpe?.obj?.projects?.bookmarks?.pj ?? []));
  return keys;
};

// the default project keeps the plain 'portals' and 'maps' keys, the only ones an older client reads
window.plugin.bookmarks.makeSyncKey = (storageKey, list) =>
  storageKey === window.plugin.bookmarks.DEFAULT_KEY_STORAGE ? list : storageKey + window.plugin.bookmarks.SYNC_KEY_DELIMITER + list;

window.plugin.bookmarks.parseSyncKey = (syncKey) => {
  const idx = syncKey.lastIndexOf(window.plugin.bookmarks.SYNC_KEY_DELIMITER);
  if (idx === -1) return { storageKey: window.plugin.bookmarks.DEFAULT_KEY_STORAGE, list: syncKey };
  return { storageKey: syncKey.slice(0, idx), list: syncKey.slice(idx + window.plugin.bookmarks.SYNC_KEY_DELIMITER.length) };
};

window.plugin.bookmarks.seedProject = (storageKey) => {
  let data: Partial<BookmarksProject> = {};
  const raw = localStorage[storageKey];
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      console.warn(`bookmarks: failed to parse localStorage[${storageKey}] while seeding sync`);
    }
  }

  window.plugin.bookmarks.LIST_TYPES.forEach((list) => {
    window.plugin.bookmarks.bkmrksObj[window.plugin.bookmarks.makeSyncKey(storageKey, list)] = data[list] ?? window.plugin.bookmarks.emptyList();
  });
};

window.plugin.bookmarks.seedSyncMap = () => {
  window.plugin.bookmarks.bkmrksObj = {};
  window.plugin.bookmarks.getAllProjectKeys().forEach(window.plugin.bookmarks.seedProject);
};

// a queued key with nothing behind it tells sync to drop it
window.plugin.bookmarks.queueProject = (storageKey) => {
  window.plugin.bookmarks.LIST_TYPES.forEach((list) => {
    window.plugin.bookmarks.updateQueue[window.plugin.bookmarks.makeSyncKey(storageKey, list)] = true;
  });
};

window.plugin.bookmarks.reconcileAfterMpeChange = (data) => {
  if (data?.data?.namespace !== 'bookmarks') return;

  const valid = new Set(window.plugin.bookmarks.getAllProjectKeys());
  const gone = new Set<string>();
  const dropped = Object.keys(window.plugin.bookmarks.bkmrksObj).filter((syncKey) => {
    const { storageKey, list } = window.plugin.bookmarks.parseSyncKey(syncKey);
    // a mark outlives the project it belongs to
    if (list === window.plugin.bookmarks.DELETED_MARK || valid.has(storageKey)) return false;
    gone.add(storageKey);
    return true;
  });
  dropped.forEach((syncKey) => {
    delete window.plugin.bookmarks.bkmrksObj[syncKey];
    window.plugin.bookmarks.updateQueue[syncKey] = true;
  });
  gone.forEach((deletedKey) => {
    const mark = window.plugin.bookmarks.makeSyncKey(deletedKey, window.plugin.bookmarks.DELETED_MARK);
    window.plugin.bookmarks.bkmrksObj[mark] = Date.now();
    window.plugin.bookmarks.updateQueue[mark] = true;
  });

  // a project created a moment ago has no entry yet
  const storageKey = window.plugin.bookmarks.KEY_STORAGE;
  const isNew = !(window.plugin.bookmarks.makeSyncKey(storageKey, 'portals') in window.plugin.bookmarks.bkmrksObj);
  if (isNew) {
    window.plugin.bookmarks.seedProject(storageKey);
    window.plugin.bookmarks.queueProject(storageKey);
    // the project is back, so its mark goes
    const mark = window.plugin.bookmarks.makeSyncKey(storageKey, window.plugin.bookmarks.DELETED_MARK);
    delete window.plugin.bookmarks.bkmrksObj[mark];
    window.plugin.bookmarks.updateQueue[mark] = true;
  }

  if (dropped.length === 0 && !isNew) return;
  window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATE_QUEUE);
  window.plugin.bookmarks.delaySync();
};

window.plugin.bookmarks.registerFieldForSyncing = () => {
  // sync may not be loaded yet, and fires this hook once it is
  if (!window.plugin.sync) {
    window.addHook('pluginSyncReady', window.plugin.bookmarks.registerFieldForSyncing);
    return;
  }
  window.plugin.bookmarks.seedSyncMap();
  window.addHook('mpe', window.plugin.bookmarks.reconcileAfterMpeChange);
  // MPE can register its projects after the seeding above, leaving them out of the map
  window.addHook('pluginMpeReady', window.plugin.bookmarks.seedSyncMap);
  window.plugin.sync.registerMapForSync(
    'bookmarks',
    window.plugin.bookmarks.SYNC_FIELD,
    window.plugin.bookmarks.syncCallback,
    window.plugin.bookmarks.syncInitialized
  );
};

// fullUpdated is set whenever the file was last written by another client, meaning sync has
// just replaced the map wholesale, so every project's localStorage is rebuilt from it
window.plugin.bookmarks.syncCallback = (pluginName, fieldName, e, fullUpdated) => {
  if (fieldName !== window.plugin.bookmarks.SYNC_FIELD || !fullUpdated) return;

  const byProject: Record<string, Partial<BookmarksProject>> = {};
  const marked = new Map<string, unknown>();
  Object.entries(window.plugin.bookmarks.bkmrksObj).forEach(([syncKey, folders]) => {
    const { storageKey, list } = window.plugin.bookmarks.parseSyncKey(syncKey);
    if (list === window.plugin.bookmarks.DELETED_MARK) {
      marked.set(storageKey, folders);
      return;
    }
    // a key some other client keeps in the same file
    if (!window.plugin.bookmarks.LIST_TYPES.includes(list as BookmarksListType)) return;
    (byProject[storageKey] ??= {})[list as BookmarksListType] = folders as BookmarkList<any>;
  });
  Object.entries(byProject).forEach(([storageKey, data]) => {
    window.plugin.bookmarks.LIST_TYPES.forEach((list) => (data[list] ??= window.plugin.bookmarks.emptyList()));
    localStorage[storageKey] = JSON.stringify(data);
  });

  let dropMark = false;
  marked.forEach((markedAt, storageKey) => {
    // the default project is never deleted, whatever the file says
    if (storageKey === window.plugin.bookmarks.DEFAULT_KEY_STORAGE) return;

    const recreated = storageKey in byProject;
    if (!recreated) delete localStorage[storageKey];

    // a mark is dropped once the project is back, or once it has outlived its purpose
    const age = Date.now() - (Number.isFinite(markedAt) ? (markedAt as number) : Date.now());
    if (recreated || age > window.plugin.bookmarks.DELETED_MARK_TTL) {
      const mark = window.plugin.bookmarks.makeSyncKey(storageKey, window.plugin.bookmarks.DELETED_MARK);
      delete window.plugin.bookmarks.bkmrksObj[mark];
      window.plugin.bookmarks.updateQueue[mark] = true;
      dropMark = true;
    }
  });

  // the project open right now may be one of those just deleted
  if (marked.has(window.plugin.bookmarks.KEY_STORAGE) && !(window.plugin.bookmarks.KEY_STORAGE in byProject)) {
    window.plugin.mpe?.action?.switchProject?.('bookmarks', window.plugin.bookmarks.DEFAULT_KEY_STORAGE);
  }

  // so MPE learns about projects that arrived or went away on another device
  window.plugin.mpe?.data?.scanStorageForOne?.('bookmarks');

  // an older client writes the file without these keys, so the local copy is kept and pushed back
  const missing = window.plugin.bookmarks.getAllProjectKeys().filter((storageKey) => !(storageKey in byProject));
  missing.forEach((storageKey) => {
    window.plugin.bookmarks.seedProject(storageKey);
    window.plugin.bookmarks.queueProject(storageKey);
  });
  if (missing.length > 0 || dropMark) {
    window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATE_QUEUE);
    window.plugin.bookmarks.delaySync();
  }

  window.plugin.bookmarks.refreshBkmrks();
  window.plugin.bookmarks.resetAllStars();
  window.runHooks('pluginBkmrksSyncEnd', { target: 'all', action: 'sync' });
  console.log('BOOKMARKS: rebuilt from remote sync');
};

// syncing of the field is initialized, upload all queued update
window.plugin.bookmarks.syncInitialized = (pluginName, fieldName) => {
  if (fieldName !== window.plugin.bookmarks.SYNC_FIELD) return;
  window.plugin.bookmarks.enableSync = true;
  if (Object.keys(window.plugin.bookmarks.updateQueue).length > 0) {
    window.plugin.bookmarks.delaySync();
  }
};

window.plugin.bookmarks.storeLocal = function (mapping) {
  if (typeof window.plugin.bookmarks[mapping.field] !== 'undefined' && window.plugin.bookmarks[mapping.field] !== null) {
    localStorage[mapping.key] = JSON.stringify(window.plugin.bookmarks[mapping.field]);
  } else {
    localStorage.removeItem(mapping.key);
  }
};

window.plugin.bookmarks.syncBkmrks = function () {
  const storageKey = window.plugin.bookmarks.KEY_STORAGE;
  window.plugin.bookmarks.seedProject(storageKey);
  window.plugin.bookmarks.queueProject(storageKey);
  window.plugin.bookmarks.storeLocal(window.plugin.bookmarks.UPDATE_QUEUE);
  window.plugin.bookmarks.delaySync();
};

/** ************************************************************************************************************************************************************/
/** HIGHLIGHTER ************************************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
window.plugin.bookmarks.highlight = function (data) {
  const guid = data.portal.options.ent[0];
  if (window.plugin.bookmarks.findByGuid(guid)) {
    data.portal.setStyle({ fillColor: 'red' });
  }
};

window.plugin.bookmarks.highlightRefresh = function (data) {
  if (window._current_highlighter === 'Bookmarked Portals') {
    if (
      data.action === 'sync' ||
      data.target === 'portal' ||
      (data.target === 'folder' && data.action === 'remove') ||
      (data.target === 'all' && data.action === 'import') ||
      (data.target === 'all' && data.action === 'reset') ||
      (data.target === 'all' && data.action === 'MPEswitch')
    ) {
      IITC.portal.highlighter.change('Bookmarked Portals');
    }
  }
};

/** ************************************************************************************************************************************************************/
/** BOOKMARKED PORTALS LAYER ***********************************************************************************************************************************/
/** ************************************************************************************************************************************************************/
window.plugin.bookmarks.addAllStars = function () {
  const list = window.plugin.bookmarks.currentProject.portals;

  for (const idFolders in list) {
    for (const idBkmrks in list[idFolders]['bkmrk']) {
      // the coordinates as text, as ever
      const latlng = list[idFolders]['bkmrk'][idBkmrks].latlng.split(',') as unknown as L.LatLngTuple;
      const guid = list[idFolders]['bkmrk'][idBkmrks].guid;
      const lbl = list[idFolders]['bkmrk'][idBkmrks].label;
      window.plugin.bookmarks.addStar(guid, latlng, lbl);
    }
  }
};

window.plugin.bookmarks.resetAllStars = function () {
  for (const guid in window.plugin.bookmarks.starLayers) {
    const starInLayer = window.plugin.bookmarks.starLayers[guid];
    window.plugin.bookmarks.starLayerGroup!.removeLayer(starInLayer);
    delete window.plugin.bookmarks.starLayers[guid];
  }
  window.plugin.bookmarks.addAllStars();
  console.log('resetAllStars done');
};

window.plugin.bookmarks.addStar = function (guid, latlng, lbl) {
  // one star for a portal, also one bookmarked twice (as an import may have it)
  const previous = window.plugin.bookmarks.starLayers[guid];
  if (previous) window.plugin.bookmarks.starLayerGroup!.removeLayer(previous);
  const star = new L.Marker(latlng, {
    icon: new L.Icon({
      iconUrl: '@include_img:images/marker-star.png@',
      iconAnchor: [15, 40],
      iconSize: [30, 40],
      tooltipAnchor: IITC.map.tooltipAnchors.pinHead as unknown as L.PointTuple,
    }),
  });
  // a portal loaded without its details has no title
  if (lbl && !IITC.utils.isTouchDevice()) star.bindTooltip(IITC.utils.escapeHtml(lbl));
  window.registerMarkerForOMS(star);
  star.on('spiderfiedclick', function () {
    IITC.portal.display.renderDetails(guid);
  });

  window.plugin.bookmarks.starLayers[guid] = star;
  star.addTo(window.plugin.bookmarks.starLayerGroup!);
};

window.plugin.bookmarks.editStar = function (data) {
  if (data.target === 'portal') {
    if (data.action === 'add') {
      const guid = data.guid!;
      const latlng = window.portals[guid].getLatLng();
      const lbl = window.portals[guid].options.data.title;
      window.plugin.bookmarks.addStar(guid, latlng, lbl);
    } else if (data.action === 'remove') {
      // the portal keeps its star while another of its bookmarks is left
      if (window.plugin.bookmarks.findByGuid(data.guid!)) return;
      const starInLayer = window.plugin.bookmarks.starLayers[data.guid!];
      window.plugin.bookmarks.starLayerGroup!.removeLayer(starInLayer);
      delete window.plugin.bookmarks.starLayers[data.guid!];
    }
  } else if ((data.target === 'all' && (data.action === 'import' || data.action === 'reset')) || (data.target === 'folder' && data.action === 'remove')) {
    window.plugin.bookmarks.resetAllStars();
  }
};

/** ************************************************************************************************************************************************************/

window.plugin.bookmarks.setupPortalsList = function () {
  function onBookmarkChanged(data: BookmarksEditEvent) {
    console.log(data, data.target, data.guid);

    if (data.target === 'portal' && data.guid) {
      const cells = document.querySelectorAll('[data-list-bookmark="' + data.guid + '"]');
      if (window.plugin.bookmarks.findByGuid(data.guid)) cells.forEach((cell) => cell.classList.add('favorite'));
      else cells.forEach((cell) => cell.classList.remove('favorite'));
    } else {
      document.querySelectorAll('[data-list-bookmark]').forEach(function (element) {
        const guid = element.getAttribute('data-list-bookmark')!;
        if (window.plugin.bookmarks.findByGuid(guid)) element.classList.add('favorite');
        else element.classList.remove('favorite');
      });
    }
  }

  window.addHook('pluginBkmrksEdit', onBookmarkChanged);
  window.addHook('pluginBkmrksSyncEnd', onBookmarkChanged);

  window.plugin.portalslist.fields.unshift({
    // insert at first column
    title: '',
    value: function (portal) {
      return portal.options.guid;
    }, // we store the guid, but implement a custom comparator so the list does sort properly without closing and reopening the dialog
    sort: function (guidA, guidB) {
      const infoA = window.plugin.bookmarks.findByGuid(guidA);
      const infoB = window.plugin.bookmarks.findByGuid(guidB);
      if (infoA && !infoB) return 1;
      if (infoB && !infoA) return -1;
      return 0;
    },
    format: function (cell, portal, guid) {
      cell.classList.add('portal-list-bookmark');
      cell.setAttribute('data-list-bookmark', guid);

      // for some reason, jQuery removes event listeners when the list is sorted. Therefore we use DOM's addEventListener
      cell.insertAdjacentHTML('beforeend', '<iitc-icon filled>star</iitc-icon>');
      cell.lastElementChild!.addEventListener(
        'click',
        function () {
          if (window.plugin.bookmarks.findByGuid(guid)) {
            window.plugin.bookmarks.switchStarPortal(guid);
          } else {
            window.plugin.bookmarks.addPortalBookmarkByMarker(portal, true);
          }
        },
        false
      );

      if (window.plugin.bookmarks.findByGuid(guid)) cell.className += ' favorite';
    },
  } satisfies PortalsListField<string>);
};

window.plugin.bookmarks.setupContent = function () {
  window.plugin.bookmarks.htmlBkmrksBox =
    '<div id="bookmarksBox">' +
    ' <div id="topBar">' +
    '  <a id="bookmarksMin" class="btn" onclick="window.plugin.bookmarks.switchStatusBkmrksBox(0);return false;" data-popover="Minimize" aria-label="Minimize">-</a>' +
    '  <div class="handle">...</div>' +
    '  <a id="bookmarksDel" class="btn" onclick="window.plugin.bookmarks.deleteMode();return false;" data-popover="Show/Hide \'X\' button">Show/Hide "X" button</a>' +
    ' </div>' +
    ' <div id="bookmarksTypeBar">' +
    '  <h5 class="bkmrk_maps current" onclick="window.plugin.bookmarks.switchPageBkmrksBox(this, 0);return false">Maps</h5>' +
    '  <h5 class="bkmrk_portals" onclick="window.plugin.bookmarks.switchPageBkmrksBox(this, 1);return false">Portals</h5>' +
    '  <div style="clear:both !important;"></div>' +
    ' </div>' +
    ' <div id="bkmrk_maps" class="bookmarkList current">' +
    '  <div class="addForm">' +
    '   <input placeholder="Insert label" />' +
    '   <a class="newMap" onclick="window.plugin.bookmarks.addElement(this, \'map\');return false;">+ Map</a>' +
    '   <a class="newFolder" onclick="window.plugin.bookmarks.addElement(this, \'folder\');return false;">+ Folder</a>' +
    '  </div>' +
    ' </div>' +
    ' <div id="bkmrk_portals" class="bookmarkList">' +
    '  <div class="addForm">' +
    '   <input placeholder="Insert label" />' +
    '   <a class="newFolder" onclick="window.plugin.bookmarks.addElement(this, \'folder\');return false;">+ Folder</a>' +
    '  </div>' +
    ' </div>' +
    ' <div style="border-bottom-width:1px;"></div>' +
    '</div>';

  window.plugin.bookmarks.htmlDisabledMessage = '<div data-popover="Your browser do not support localStorage">Plugin Bookmarks disabled*.</div>';
  window.plugin.bookmarks.htmlStar =
    '<a class="bkmrksStar" accesskey="b" onclick="window.plugin.bookmarks.switchStarPortal();return false;" data-popover="Save this portal in your bookmarks [b]" aria-label="Save this portal in your bookmarks"><iitc-icon filled>star</iitc-icon></a>';
  window.plugin.bookmarks.htmlMoveBtn =
    '<a id="bookmarksMove" class="btn" onclick="window.plugin.bookmarks.moveMode();return false;">Show/Hide "Move" button</a>';
};

/** ************************************************************************************************************************************************************/
window.plugin.bookmarks.initMPE = function () {
  // MPE may not be loaded yet, and fires this hook once it is
  if (!window.plugin.mpe) {
    window.addHook('pluginMpeReady', window.plugin.bookmarks.initMPE);
    return;
  }

  window.plugin.mpe.setMultiProjects({
    namespace: 'bookmarks',
    title: 'Bookmarks for Maps and Portals',
    icon: 'bookmark',
    fa: 'fa-bookmark',
    defaultKey: window.plugin.bookmarks.DEFAULT_KEY_STORAGE,
    func_setKey: function (newKey: string) {
      window.plugin.bookmarks.KEY_STORAGE = newKey;
    },
    func_post: function () {
      // Delete all Markers (stared portals)
      for (const guid in window.plugin.bookmarks.starLayers) {
        const starInLayer = window.plugin.bookmarks.starLayers[guid];
        window.plugin.bookmarks.starLayerGroup!.removeLayer(starInLayer);
        delete window.plugin.bookmarks.starLayers[guid];
      }
      // Create Storage if not exist
      window.plugin.bookmarks.createStorage();
      // Load Storage
      window.plugin.bookmarks.loadStorage();
      // window.plugin.bookmarks.saveStorage();

      // Delete and Regenerate Bookmark Lists
      window.plugin.bookmarks.refreshBkmrks();

      // Add Markers (stared portals)
      window.plugin.bookmarks.addAllStars();

      // Refresh Highlighter
      window.plugin.bookmarks.highlightRefresh({ target: 'all', action: 'MPEswitch' });
    },
  });
};

/** ************************************************************************************************************************************************************/

const setup = function () {
  window.plugin.bookmarks.isSmart = IITC.utils.isSmartphone();
  window.plugin.bookmarks.registerOptions();

  // HOOKS:
  // - pluginBkmrksEdit:    fired when a bookmarks/folder is removed, added or sorted,
  //                        also when a folder is opened/closed.
  // - pluginBkmrksSyncEnd: fired when the sync is finished;

  // If the storage not exists or is a old version
  window.plugin.bookmarks.createStorage();
  window.plugin.bookmarks.upgradeToNewStorage();

  // Load data from localStorage
  window.plugin.bookmarks.loadStorage();
  window.plugin.bookmarks.loadStorageBox();
  window.plugin.bookmarks.setupContent();
  window.plugin.bookmarks.setupCSS();

  if (!window.plugin.bookmarks.isSmart) {
    document.body.insertAdjacentHTML('beforeend', window.plugin.bookmarks.htmlBkmrksBox);
    window.plugin.bookmarks.addBoxButton();
    // jQuery UI
    ($('#bookmarksBox') as any).draggable({ handle: '.handle', containment: 'window' });
    (
      $(
        '#bookmarksBox #bookmarksMin , #bookmarksBox ul li, #bookmarksBox ul li a, #bookmarksBox ul li a span, #bookmarksBox h5, #bookmarksBox .addForm a'
      ) as any
    ).disableSelection();
    // pixels for numbers, as jQuery's css() took them
    const box = document.getElementById('bookmarksBox')!;
    const { x, y } = window.plugin.bookmarks.statusBox.pos;
    box.style.top = typeof x === 'number' ? x + 'px' : x;
    box.style.left = typeof y === 'number' ? y + 'px' : y;
  } else {
    document.body.insertAdjacentHTML('beforeend', window.plugin.bookmarks.htmlBkmrksBox);
    document.getElementById('bookmarksBox')!.style.display = 'none';

    if (window.useAppPanes()) window.app.addPane('plugin-bookmarks', 'Bookmarks', 'bookmark');
    window.addHook('paneChanged', window.plugin.bookmarks.onPaneChanged);
  }
  IITC.toolbox.addButton({
    label: 'Auto draw',
    title: 'Draw lines/triangles between bookmarked portals [q]',
    action: window.plugin.bookmarks.dialogDrawer,
    accesskey: 'q',
  });

  if (window.plugin.bookmarks.isSmart) {
    // $('#bookmarksBox #topBar').prepend(window.plugin.bookmarks.htmlCallSetBox+window.plugin.bookmarks.htmlCalldrawBox); // work in progress
    document.querySelectorAll('#bookmarksBox #topBar').forEach((bar) => bar.insertAdjacentHTML('beforeend', window.plugin.bookmarks.htmlMoveBtn));
  }

  window.plugin.bookmarks.loadList('maps');
  window.plugin.bookmarks.loadList('portals');
  window.plugin.bookmarks.makeListsSortable();

  if (window.plugin.bookmarks.statusBox['show'] === 0) {
    window.plugin.bookmarks.switchStatusBkmrksBox(0);
  }
  if (window.plugin.bookmarks.statusBox['page'] === 1) {
    document.querySelector<HTMLElement>('#bookmarksBox h5.bkmrk_portals')?.click();
  }

  window.addHook('portalSelected', window.plugin.bookmarks.onPortalSelected);
  window.addHook('portalDetailsUpdated', window.plugin.bookmarks.onPortalSelected);
  window.addHook('search', window.plugin.bookmarks.onSearch);

  // MPE has to know the projects before syncing seeds them
  window.plugin.bookmarks.initMPE();

  // Sync
  window.addHook('pluginBkmrksEdit', window.plugin.bookmarks.syncBkmrks);
  window.plugin.bookmarks.registerFieldForSyncing();

  // Highlighter - bookmarked portals
  window.addHook('pluginBkmrksEdit', window.plugin.bookmarks.highlightRefresh);
  window.addHook('pluginBkmrksSyncEnd', window.plugin.bookmarks.highlightRefresh);
  IITC.portal.highlighter.add('Bookmarked Portals', window.plugin.bookmarks.highlight);

  // Layer - Bookmarked portals
  window.plugin.bookmarks.starLayerGroup = new L.LayerGroup();
  window.layerChooser.addOverlay(window.plugin.bookmarks.starLayerGroup, 'Bookmarked Portals', { default: false });
  window.plugin.bookmarks.addAllStars();
  window.addHook('pluginBkmrksEdit', window.plugin.bookmarks.editStar);
  window.addHook('pluginBkmrksSyncEnd', window.plugin.bookmarks.resetAllStars);

  // the plugin may not be there
  if ((window.plugin as Partial<IITCPlugins>).portalslist) {
    window.plugin.bookmarks.setupPortalsList();
  }
};
// moved setupCSS to the end to improve readability of built script
window.plugin.bookmarks.setupCSS = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.innerHTML = '@include_css:bookmarks.css@';
  document.head.append(style);
};
