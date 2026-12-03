// @author         xelio
// @name           Keys
// @category       Misc
// @version        0.4.4
// @description    Allow manual entry of key counts for each portal. Use the 'keys-on-map' plugin to show the numbers on the map, and 'sync' to share between multiple browsers or desktop/mobile.

import type { PortalMarker } from '../core/code/portal_marker';

/** The key counts by portal guid, as stored; null in a queue for a count removed. */
type KeyCounts = Record<string, number>;
type KeyQueue = Record<string, number | null>;

/** Where a field of the plugin is stored, and how what is read is converted. */
interface StorageMapping {
  key: string;
  field: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the stored JSON, as the field takes it
  convertFunc?(stored: any): unknown;
}

/** The change sync reports for a field. */
interface SyncEvent {
  isLocal: boolean;
  property: string;
}

interface Keys {
  (): void;
  SYNC_DELAY: number;
  LOCAL_STORAGE_KEY: string;
  KEY: StorageMapping;
  UPDATE_QUEUE: StorageMapping;
  UPDATING_QUEUE: StorageMapping;
  keys: KeyCounts;
  updateQueue: KeyQueue;
  updatingQueue: KeyQueue;
  enableSync: boolean;
  disabledMessage: string | null;
  contentHTML: string | null;
  // the fields named by the mappings
  [field: string]: unknown;
  addToSidebar(): void;
  updateDisplayCount(): void;
  addKey(addCount: number, guid?: string): void;
  delaySync: { (): void; timer?: ReturnType<typeof setTimeout> | null };
  syncNow(): void;
  registerFieldForSyncing: () => void;
  syncCallback(pluginName: string, fieldName: string, e: SyncEvent | null | undefined, fullUpdated?: boolean): void;
  syncInitialed(pluginName: string, fieldName: string): void;
  storeLocal(mapping: StorageMapping): void;
  loadLocal(mapping: StorageMapping): void;
  loadKeys(): void;
  setupCSS(): void;
  setupContent(): void;
  setupPortalsList(): void;
}

/** A column of the portals list (plugins/portals-list.js), as this plugin adds one. */
interface PortalsListField {
  title: string;
  value(portal: PortalMarker): string;
  sort(a: string, b: string): number;
  format(cell: HTMLTableCellElement, portal: PortalMarker, guid: string): void;
}

declare global {
  interface IITCPlugins {
    keys: Keys;
  }
}

const changelog = [
  {
    version: '0.4.4',
    changes: ['Register with the Sync plugin regardless of plugin load order', 'Draw icons from the bundled font'],
  },
  {
    version: '0.4.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.4.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.4.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.keys = function () {} as Keys;

// delay in ms
window.plugin.keys.SYNC_DELAY = 5000;

window.plugin.keys.LOCAL_STORAGE_KEY = 'plugin-keys-data';

window.plugin.keys.KEY = { key: 'plugin-keys-data', field: 'keys' };
window.plugin.keys.UPDATE_QUEUE = { key: 'plugin-keys-data-queue', field: 'updateQueue' };
window.plugin.keys.UPDATING_QUEUE = { key: 'plugin-keys-data-updating-queue', field: 'updatingQueue' };

window.plugin.keys.keys = {};
window.plugin.keys.updateQueue = {};
window.plugin.keys.updatingQueue = {};

window.plugin.keys.enableSync = false;

window.plugin.keys.disabledMessage = null;
window.plugin.keys.contentHTML = null;

window.plugin.keys.addToSidebar = function () {
  const previews = document.querySelectorAll('#portaldetails > .imgpreview');
  if (typeof Storage === 'undefined') {
    for (const preview of previews) preview.insertAdjacentHTML('afterend', window.plugin.keys.disabledMessage!);
    return;
  }

  for (const preview of previews) preview.insertAdjacentHTML('afterend', window.plugin.keys.contentHTML!);
  window.plugin.keys.updateDisplayCount();
};

window.plugin.keys.updateDisplayCount = function () {
  const guid = window.selectedPortal;
  const count = (guid && window.plugin.keys.keys[guid]) || 0;
  const display = document.getElementById('keys-count');
  if (display) display.textContent = String(count);
};

window.plugin.keys.addKey = function (addCount, guid) {
  if (guid === undefined) guid = window.selectedPortal as string;

  const oldCount = window.plugin.keys.keys[guid];
  const newCount = Math.max((oldCount || 0) + addCount, 0);
  if (oldCount !== newCount) {
    if (newCount === 0) {
      delete window.plugin.keys.keys[guid];
      window.plugin.keys.updateQueue[guid] = null;
    } else {
      window.plugin.keys.keys[guid] = newCount;
      window.plugin.keys.updateQueue[guid] = newCount;
    }

    window.plugin.keys.storeLocal(window.plugin.keys.KEY);
    window.plugin.keys.storeLocal(window.plugin.keys.UPDATE_QUEUE);
    window.plugin.keys.updateDisplayCount();
    window.runHooks('pluginKeysUpdateKey', { guid: guid, count: newCount });
    window.plugin.keys.delaySync();
  }
};

// Delay the syncing to group a few updates in a single request
window.plugin.keys.delaySync = function () {
  if (!window.plugin.keys.enableSync) return;
  clearTimeout(window.plugin.keys.delaySync.timer!);
  window.plugin.keys.delaySync.timer = setTimeout(function () {
    window.plugin.keys.delaySync.timer = null;
    window.plugin.keys.syncNow();
  }, window.plugin.keys.SYNC_DELAY);
};

// Store the updateQueue in updatingQueue and upload
window.plugin.keys.syncNow = function () {
  if (!window.plugin.keys.enableSync) return;
  // as $.extend: the values set, over those there
  for (const guid in window.plugin.keys.updateQueue) {
    const count = window.plugin.keys.updateQueue[guid];
    if (count !== undefined) window.plugin.keys.updatingQueue[guid] = count;
  }
  window.plugin.keys.updateQueue = {};
  window.plugin.keys.storeLocal(window.plugin.keys.UPDATING_QUEUE);
  window.plugin.keys.storeLocal(window.plugin.keys.UPDATE_QUEUE);

  window.plugin.sync.updateMap('keys', 'keys', Object.keys(window.plugin.keys.updatingQueue));
};

window.plugin.keys.registerFieldForSyncing = () => {
  // sync may not be loaded yet, and fires this hook once it is
  if (!window.plugin.sync) {
    window.addHook('pluginSyncReady', window.plugin.keys.registerFieldForSyncing);
    return;
  }
  window.plugin.sync.registerMapForSync('keys', 'keys', window.plugin.keys.syncCallback, window.plugin.keys.syncInitialed);
};

// Call after local or remote change uploaded
window.plugin.keys.syncCallback = function (pluginName, fieldName, e, fullUpdated) {
  if (fieldName === 'keys') {
    window.plugin.keys.storeLocal(window.plugin.keys.KEY);
    // All data is replaced if other client update the data during this client offline,
    // fire 'pluginKeysRefreshAll' to notify a full update
    if (fullUpdated) {
      window.plugin.keys.updateDisplayCount();
      window.runHooks('pluginKeysRefreshAll');
      return;
    }

    if (!e) return;
    if (e.isLocal) {
      // Update pushed successfully, remove it from updatingQueue
      delete window.plugin.keys.updatingQueue[e.property];
    } else {
      // Remote update
      delete window.plugin.keys.updateQueue[e.property];
      window.plugin.keys.storeLocal(window.plugin.keys.UPDATE_QUEUE);
      window.plugin.keys.updateDisplayCount();
      window.runHooks('pluginKeysUpdateKey', { guid: e.property, count: window.plugin.keys.keys[e.property] });
    }
  }
};

// syncing of the field is initialed, upload all queued update
window.plugin.keys.syncInitialed = function (pluginName, fieldName) {
  if (fieldName === 'keys') {
    window.plugin.keys.enableSync = true;
    if (Object.keys(window.plugin.keys.updateQueue).length > 0) {
      window.plugin.keys.delaySync();
    }
  }
};

window.plugin.keys.storeLocal = function (mapping) {
  if (typeof window.plugin.keys[mapping.field] !== 'undefined' && window.plugin.keys[mapping.field] !== null) {
    localStorage[mapping.key] = JSON.stringify(window.plugin.keys[mapping.field]);
  } else {
    localStorage.removeItem(mapping.key);
  }
};

window.plugin.keys.loadLocal = function (mapping) {
  const objectJSON = localStorage[mapping.key];
  if (!objectJSON) return;
  window.plugin.keys[mapping.field] = mapping.convertFunc ? mapping.convertFunc(JSON.parse(objectJSON)) : JSON.parse(objectJSON);
};

// For backward compatibility, will change to use loadLocal after a few version
window.plugin.keys.loadKeys = function () {
  const keysObjectJSON = localStorage[window.plugin.keys.KEY.key];
  if (!keysObjectJSON) return;
  const keysObject = JSON.parse(keysObjectJSON);
  // Move keys data up one level, it was {keys: keys_data} in localstorage in previous version
  window.plugin.keys.keys = keysObject.keys ? keysObject.keys : keysObject;
  if (keysObject.keys) window.plugin.keys.storeLocal(window.plugin.keys.KEY);
};

window.plugin.keys.setupCSS = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = '@include_string:keys.css@';
  document.head.append(style);
};

window.plugin.keys.setupContent = function () {
  window.plugin.keys.contentHTML =
    '<div id="keys-content-outer">' +
    ' <div id="keys-label" data-popover="Problem? Point to the question mark!">Key(s):</div>' +
    ' <div id="keys-subtract" class="keys-button" onclick="window.plugin.keys.addKey(-1);">' +
    '  <iitc-icon label="Remove" fallback="−">remove</iitc-icon>' +
    ' </div>' +
    ' <div id="keys-count" data-popover="Problem? Point to the question mark!"></div>' +
    ' <div id="keys-add" class="keys-button" onclick="window.plugin.keys.addKey(1);">' +
    '  <iitc-icon label="Add" fallback="+">add</iitc-icon>' +
    ' </div>' +
    ' <div id="keys-help" data-popover="You MUST manually input your count of keys!\n' +
    'This plugin CANNOT automatically get the keys from Ingress!"><iitc-icon fallback="?">help</iitc-icon></div>' +
    '</div>';
  window.plugin.keys.disabledMessage = '<div id="keys-content-outer" data-popover="Your browser do not support localStorage">Plugin Keys disabled</div>';
};

window.plugin.keys.setupPortalsList = function () {
  window.addHook('pluginKeysUpdateKey', function (data: { guid: string; count?: number | null }) {
    // as jQuery's .text(), which leaves the text when given undefined, and empties it when given null
    if (data.count === undefined) return;
    for (const element of document.querySelectorAll('[data-list-keycount="' + data.guid + '"]')) {
      element.textContent = data.count === null ? '' : String(data.count);
    }
  });

  window.addHook('pluginKeysRefreshAll', function () {
    for (const element of document.querySelectorAll('[data-list-keycount]')) {
      const guid = element.getAttribute('data-list-keycount')!;
      element.textContent = String(window.plugin.keys.keys[guid] || 0);
    }
  });

  (window.plugin.portalslist.fields as PortalsListField[]).push({
    title: 'Keys',
    value: function (portal) {
      return portal.options.guid;
    }, // we store the guid, but implement a custom comparator so the list does sort properly without closing and reopening the dialog
    sort: function (guidA, guidB) {
      const keysA = window.plugin.keys.keys[guidA] || 0;
      const keysB = window.plugin.keys.keys[guidB] || 0;
      return keysA - keysB;
    },
    format: function (cell, portal, guid) {
      cell.classList.add('alignR', 'portal-list-keys', 'ui-dialog-buttonset'); // ui-dialog-buttonset for proper button styles
      const count = document.createElement('span');
      count.textContent = String(window.plugin.keys.keys[guid] || 0);
      count.setAttribute('class', 'value');
      count.setAttribute('data-list-keycount', guid);
      cell.append(count);
      // the list is sorted by moving its rows, so the buttons keep DOM listeners
      const plus = document.createElement('button');
      plus.textContent = '+';
      plus.className = 'plus';
      cell.append(plus);
      plus.addEventListener(
        'click',
        function () {
          window.plugin.keys.addKey(1, guid);
        },
        false
      );
      const minus = document.createElement('button');
      minus.textContent = '-';
      minus.className = 'minus';
      cell.append(minus);
      minus.addEventListener(
        'click',
        function () {
          window.plugin.keys.addKey(-1, guid);
        },
        false
      );
    },
  });
};

const setup = function () {
  // HOOKS:
  // - pluginKeysUpdateKey
  // - pluginKeysRefreshAll

  window.plugin.keys.setupCSS();
  window.plugin.keys.setupContent();
  window.plugin.keys.loadLocal(window.plugin.keys.UPDATE_QUEUE);
  window.plugin.keys.loadKeys();
  window.addHook('portalDetailsUpdated', window.plugin.keys.addToSidebar);
  window.plugin.keys.registerFieldForSyncing();

  // portals list may not be installed
  if ((window.plugin as Partial<IITCPlugins>).portalslist) {
    window.plugin.keys.setupPortalsList();
  }
};
