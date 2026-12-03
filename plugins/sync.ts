// @author         xelio
// @name           Sync
// @category       Misc
// @version        0.6.1
// @description    Sync data between clients via Google Drive API. Only syncs data from specific plugins (currently: Keys, Bookmarks, Uniques, Draw Tools) and IITC options. Sign in via the 'Sync' link. Data is synchronized every 3 minutes.

import type { OptionsListItem } from '../core/code/options';

/* eslint-disable @typescript-eslint/no-explicit-any -- the maps synced hold whatever their plugins keep */
/* eslint-disable @typescript-eslint/no-this-alias -- the methods keep their bodies, which scripts may patch */

/**
 * Called after a change of a synced map was loaded or sent: with fullUpdated true when the map was replaced by the
 * one of another client, and with no arguments at all after each load. The third argument is always null.
 */
// sync calls it with all four once data from others replaced the local one, and with none once loaded; plugins type
// the arguments as they use them, so the parameters are compared both ways, as for a method
export type SyncCallback = {
  bivarianceHack(pluginName?: string, fieldName?: string, e?: null, fullUpdated?: boolean): void;
}['bivarianceHack'];
/** Called once a synced map is loaded and good to use. */
export type SyncInitializedCallback = { bivarianceHack(pluginName: string, fieldName: string): void }['bivarianceHack'];

export interface SyncMapOptions {
  /** the object whose [fieldName] holds the map, for a map that does not live in plugin[pluginName] */
  holder?: Record<string, any>;
}

/** The content of a file of a synced map on Google Drive. */
export interface SyncFileData {
  map: Record<string, any>;
  'last-update-uuid': string;
}

/** A value of the namespace kept in localStorage, as JSON. */
export interface SyncLocalMapping {
  key: string;
  field: string;
  convertFunc?: (value: any) => any;
}

export interface RegisteredMapOptions {
  pluginName: string;
  fieldName: string;
  holder?: Record<string, any>;
  callback?: SyncCallback | null;
  initializedCallback?: SyncInitializedCallback | null;
  authorizer: SyncAuthorizer;
  uuid: string;
}

/** A synced map, kept in the file pluginName[fieldName] of the folder of sync. */
export interface RegisteredMap {
  pluginName: string;
  fieldName: string;
  holder?: Record<string, any>;
  callback?: SyncCallback | null;
  initializedCallback?: SyncInitializedCallback | null;
  authorizer: SyncAuthorizer;
  uuid: string;
  intervalID: ReturnType<typeof setInterval> | null;
  /** the map as the file holds it */
  map: Record<string, any> | null;
  lastUpdateUUID: string | null;
  dataStorage: SyncDataManager | null;
  forceFileSearch: boolean;
  initializing: boolean;
  initialized: boolean;
  failed: boolean;
  getHolder(): Record<string, any>;
  updateMap(keyArray: string[]): void;
  isUpdatedByOthers(): boolean;
  getFileName(): string;
  initFile(callback?: () => void): void;
  /** bound to the map; called with a callback it does not use */
  initialize(callback?: () => void): void;
  prepareFileData(): SyncFileData;
  /** bound to the map */
  loadDocument(): void;
}

export interface RegisteredMapConstructor {
  new (options: RegisteredMapOptions): RegisteredMap;
  prototype: RegisteredMap;
}

/** The synced maps, by plugin and field, and the ones waiting to be loaded. */
export interface RegisteredPluginsFields {
  authorizer: SyncAuthorizer;
  pluginsfields: Record<string, Record<string, RegisteredMap>>;
  waitingInitialize: Record<string, RegisteredMap>;
  anyFail: boolean;
  timer?: ReturnType<typeof setTimeout>;
  /** false when the map is there already */
  add(registeredMap: RegisteredMap): false | undefined;
  get(pluginName: string, fieldName: string): RegisteredMap | undefined;
  /** bound */
  initializeRegistered(): void;
  /** bound */
  cleanWaitingInitialize(): void;
  /** bound */
  initializeWorker(): void;
}

export interface RegisteredPluginsFieldsConstructor {
  new (options: { authorizer: SyncAuthorizer }): RegisteredPluginsFields;
  prototype: RegisteredPluginsFields;
}

/** A file on Google Drive, in the folder of sync. */
export interface SyncDataManager {
  fileName: string;
  description: string;
  force: boolean;
  fileId: string | null;
  retryCount: number;
  /** the managers by file name, shared on the prototype */
  instances: Record<string, SyncDataManager>;
  RETRY_LIMIT: number;
  MIMETYPE_FOLDER: string;
  parentName: string;
  parentDescription: string;
  initialize(force: boolean, assignIdCallback: (id: string) => void, failedCallback: (resp?: any) => void): void;
  initFile(assignIdCallback: (id: string) => void, failedCallback: (resp?: any) => void): void;
  initParent(assignIdCallback: (id: string) => void, failedCallback: (resp?: any) => void): void;
  createFile(callback: (response: any) => void): void;
  readFile(needInitializeFileCallback: () => void, onFileLoadedCallback: (data: any) => void, handleError: (reason: any) => void): void;
  saveFile(data: SyncFileData): void;
  searchFile(callback: (response: any) => void): void;
  getSearchOption(): { q: string };
  localStorageKey(): string;
  saveFileId(): void;
  loadFileId(): void;
}

export interface SyncDataManagerConstructor {
  new (options: { fileName: string; description: string }): SyncDataManager;
  prototype: SyncDataManager;
}

/** Signs in to the Google account. */
export interface SyncAuthorizer {
  authCallback: (() => void) | Array<() => void>;
  authorizing: boolean;
  authorized: boolean;
  _userInitiatedAuth: boolean;
  API_KEY: string;
  DISCOVERY_DOCS: string[];
  CLIENT_ID: string;
  SCOPES: string;
  /** bound */
  isAuthed(): boolean;
  /** bound */
  isAuthorizing(): boolean;
  addAuthCallback(callback: () => void): void;
  authComplete(): void;
  updateSigninStatus(self: SyncAuthorizer, isSignedIn: boolean): void;
  /** bound */
  authorize(): void;
}

export interface SyncAuthorizerConstructor {
  new (options: { authCallback: (() => void) | Array<() => void> }): SyncAuthorizer;
  prototype: SyncAuthorizer;
}

export interface SyncLogEntry {
  time: Date;
  message: string;
}

/** The last message of each file, for the Sync page. */
export interface SyncLogger {
  logLimit: number;
  logUpdateCallback?: (logs: string) => void;
  logs: Record<string, SyncLogEntry>;
  /** bound; 'all' for every file */
  log(filename: string, message: string): void;
  /** bound */
  getLogs(): string;
}

export interface SyncLoggerConstructor {
  new (options: { logLimit?: number; logUpdateCallback?: (logs: string) => void }): SyncLogger;
  prototype: SyncLogger;
}

export interface Sync {
  (): void;
  parentFolderID: string | null;
  parentFolderIDrequested: boolean;
  KEY_UUID: SyncLocalMapping;
  /** of this client; set by setup */
  uuid: string | null;
  authorizer: SyncAuthorizer | null;
  registeredPluginsFields: RegisteredPluginsFields | null;
  logger: SyncLogger | null;
  checkInterval: number;
  /** pushes plugin[pluginName][fieldName][key] of each key; false when the map is not registered */
  updateMap(pluginName: string, fieldName: string, keyArray: string[]): false | undefined;
  isInitialized(pluginName: string, fieldName: string): boolean;
  getFileMap(pluginName: string, fieldName: string): Record<string, any> | undefined;
  registerMapForSync(
    pluginName: string,
    fieldName: string,
    callback?: SyncCallback | null,
    initializedCallback?: SyncInitializedCallback | null,
    mapOptions?: SyncMapOptions
  ): void;
  RegisteredMap: RegisteredMapConstructor;
  RegisteredPluginsFields: RegisteredPluginsFieldsConstructor;
  DataManager: SyncDataManagerConstructor;
  Authorizer: SyncAuthorizerConstructor;
  Logger: SyncLoggerConstructor;
  generateUUID(): string;
  storeLocal(mapping: SyncLocalMapping): void;
  loadLocal(mapping: SyncLocalMapping): void;
  loadUUID(): void;
  refreshPage: () => void;
  accountText: () => string;
  fileItems: () => OptionsListItem[];
  signOut(): Promise<void>;
  stopAllIntervals(): void;
  registerOptions: () => void;
  setupCSS(): void;
}

declare global {
  interface Window {
    /** the Google API client, loaded by the plugin */

    gapi: any;
  }
  interface IITCPlugins {
    sync: Sync;
  }
}

const changelog = [
  {
    version: '0.6.1',
    changes: ['Note Draw Tools as a synced plugin in the description', 'Let plugins register synced fields regardless of plugin load order'],
  },
  {
    version: '0.6.0',
    changes: ['Add sign-out button and display logged-in account email'],
  },
  {
    version: '0.5.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.5.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.5.1',
    changes: ['IITC.toolbox API is used to create plugin buttons'],
  },
];

// //////////////////////////////////////////////////////////////////////
// Notice for developers:
//
// You should treat the data stored on Google Drive API as volatile.
// Because if there are change in Google API client ID, Google will
// treat it as another application and could not access the data created
// by old client ID. Store any important data locally and only use this
// plugin as syncing function.
//
// Google Drive API reference
// https://developers.google.com/drive/api/v3/about-sdk
// //////////////////////////////////////////////////////////////////////

// use own namespace for plugin
window.plugin.sync = function () {} as Sync;

window.plugin.sync.parentFolderID = null;
window.plugin.sync.parentFolderIDrequested = false;
window.plugin.sync.KEY_UUID = { key: 'plugin-sync-data-uuid', field: 'uuid' };

// Each client has an unique UUID, to identify remote data is updated by other clients or not
window.plugin.sync.uuid = null;

window.plugin.sync.authorizer = null;

// Store registered CollaborativeMap
window.plugin.sync.registeredPluginsFields = null;
window.plugin.sync.logger = null;

window.plugin.sync.checkInterval = 3 * 60 * 1000; // update data every 3 minutes

// Other plugin call this function to push update to Google Drive API
// example:
// plugin.sync.updateMap('keys', 'keysdata', ['guid1', 'guid2', 'guid3'])
// Which will push plugin.keys.keysdata['guid1'] etc. to Google Drive API
window.plugin.sync.updateMap = function (pluginName, fieldName, keyArray) {
  const registeredMap = window.plugin.sync.registeredPluginsFields!.get(pluginName, fieldName);
  if (!registeredMap) return false;
  registeredMap.updateMap(keyArray);
};

const pendingRegistrations: Parameters<Sync['registerMapForSync']>[] = [];

// Tells whether the synced map is loaded and good to use; false again after a sign-out
window.plugin.sync.isInitialized = function (pluginName, fieldName) {
  return window.plugin.sync.registeredPluginsFields?.get(pluginName, fieldName)?.initialized === true;
};

// A copy of the map as the file holds it after the last load or update, or undefined until it is loaded;
// the plugin field may differ: it is replaced by the file only when another client wrote the file last
window.plugin.sync.getFileMap = function (pluginName, fieldName) {
  if (!window.plugin.sync.isInitialized(pluginName, fieldName)) return undefined;
  return structuredClone(window.plugin.sync.registeredPluginsFields!.get(pluginName, fieldName)!.map!);
};

// Other plugin call this to register a field as CollaborativeMap to sync with Google Drive API
// example: plugin.sync.registerMapForSync('keys', 'keysdata', plugin.keys.updateCallback, plugin.keys.initializedCallback)
// which register plugin.keys.keysdata
//
// updateCallback function format: function(pluginName, fieldName, null, fullUpdated)
// updateCallback will be fired when local or remote pushed update to Google Drive API
// fullUpdated is true when remote update occur during local client offline, all data is replaced by remote data
// the third parameter is always null for compatibility
//
// initializedCallback function format: function(pluginName, fieldName)
// initializedCallback will be fired when the storage finished initialize and good to use
//
// mapOptions.holder: the object whose [fieldName] holds the map, for a map that does not live in plugin[pluginName]
//
// Callable from the moment plugin.sync exists: setup replays whatever registered before it ran.
// Earlier than that there is nothing to call, so those plugins wait for the 'pluginSyncReady' hook
window.plugin.sync.registerMapForSync = function (pluginName, fieldName, callback, initializedCallback, mapOptions) {
  // authorizer and uuid only exist from setup, so buffer the arguments and register from there
  if (!window.plugin.sync.registeredPluginsFields) {
    pendingRegistrations.push([pluginName, fieldName, callback, initializedCallback, mapOptions]);
    return;
  }

  const options: RegisteredMapOptions = {
    pluginName: pluginName,
    fieldName: fieldName,
    holder: mapOptions?.holder,
    callback: callback,
    initializedCallback: initializedCallback,
    authorizer: window.plugin.sync.authorizer!,
    uuid: window.plugin.sync.uuid!,
  };
  const registeredMap = new window.plugin.sync.RegisteredMap(options);
  window.plugin.sync.registeredPluginsFields.add(registeredMap);
};

// RegisteredMap
// Create a file named pluginName[fieldName] in folder specified by authorizer
// The file use as document with JSON to store the data and uuid of last update client
// callback will called when any local/remote update happen
// initializedCallback will called when storage initialized and good to use.
window.plugin.sync.RegisteredMap = function (this: RegisteredMap, options: RegisteredMapOptions) {
  this.pluginName = options['pluginName'];
  this.fieldName = options['fieldName'];
  this.holder = options['holder'];
  this.callback = options['callback'];
  this.initializedCallback = options['initializedCallback'];
  this.authorizer = options['authorizer'];
  this.uuid = options['uuid'];

  this.intervalID = null;
  this.map = null;
  this.lastUpdateUUID = null;
  this.dataStorage = null;

  this.forceFileSearch = false;
  this.initializing = false;
  this.initialized = false;
  this.failed = false;

  this.initialize = this.initialize.bind(this);
  this.loadDocument = this.loadDocument.bind(this);
} as unknown as RegisteredMapConstructor;

// the object whose [fieldName] holds the map; plugin[pluginName] is looked up each time, as a plugin may replace it
window.plugin.sync.RegisteredMap.prototype.getHolder = function () {
  return this.holder ?? (window.plugin as unknown as Record<string, Record<string, any>>)[this.pluginName];
};

window.plugin.sync.RegisteredMap.prototype.updateMap = function (keyArray) {
  const _this = this;
  try {
    this.lastUpdateUUID = this.uuid;

    for (let ind = 0; ind < keyArray.length; ind++) {
      const key = keyArray[ind];
      const value = _this.getHolder()[_this.fieldName][key];
      if (typeof value !== 'undefined') {
        _this.map![key] = value;
      } else {
        delete _this.map![key];
      }
    }
  } finally {
    _this.dataStorage!.saveFile(_this.prepareFileData());
  }
};

window.plugin.sync.RegisteredMap.prototype.isUpdatedByOthers = function () {
  const remoteUUID = this.lastUpdateUUID!.toString();
  return remoteUUID !== '' && remoteUUID !== this.uuid;
};

window.plugin.sync.RegisteredMap.prototype.getFileName = function () {
  return this.pluginName + '[' + this.fieldName + ']';
};

window.plugin.sync.RegisteredMap.prototype.initFile = function (callback) {
  const _this = this;

  const assignIdCallback = function () {
    _this.forceFileSearch = false;
    if (callback) callback();
  };

  const failedCallback = function () {
    _this.initializing = false;
    _this.failed = true;
    window.plugin.sync.logger!.log(
      _this.getFileName(),
      'Could not create file. If this problem persist, delete this file in IITC-SYNC-DATA-V3 in your Google Drive and try again.'
    );
  };

  this.dataStorage = new window.plugin.sync.DataManager({ fileName: this.getFileName(), description: 'IITC plugin data for ' + this.getFileName() });
  this.dataStorage.initialize(this.forceFileSearch, assignIdCallback, failedCallback);
};

window.plugin.sync.RegisteredMap.prototype.initialize = function () {
  this.initFile(this.loadDocument);
};

window.plugin.sync.RegisteredMap.prototype.prepareFileData = function () {
  return { map: this.map!, 'last-update-uuid': this.uuid };
};

window.plugin.sync.RegisteredMap.prototype.loadDocument = function () {
  this.initializing = true;
  const _this = this;

  // this function called when the document is created first time
  // and the JSON file is populated with data in plugin field
  const initializeFile = function () {
    _this.map = {};

    // Init the map values if this map is first created
    const field = _this.getHolder()[_this.fieldName];
    for (const key in field) {
      _this.map[key] = field[key];
    }

    _this.dataStorage!.saveFile(_this.prepareFileData());
    window.plugin.sync.logger!.log(_this.getFileName(), 'Model initialized');
    setTimeout(function () {
      _this.loadDocument();
    }, window.plugin.sync.checkInterval);
  };

  // this function called when the document is loaded
  // update local data if the document is updated by other
  // and adding a timer to further check for updates
  const onFileLoaded = function (data: SyncFileData) {
    // a file with something else in place of the map starts over from an empty one: a plain object is one jQuery's
    // isPlainObject accepts, that is of any window
    const fileMap = data['map'];
    const proto = fileMap && Object.prototype.toString.call(fileMap) === '[object Object]' ? Object.getPrototypeOf(fileMap) : undefined;
    const constructor = proto && Object.prototype.hasOwnProperty.call(proto, 'constructor') && proto.constructor;
    const isPlainObject =
      proto === null || (typeof constructor === 'function' && Function.prototype.toString.call(constructor) === Function.prototype.toString.call(Object));
    _this.map = isPlainObject ? fileMap : {};
    _this.lastUpdateUUID = data['last-update-uuid'];

    if (!_this.intervalID) {
      _this.intervalID = setInterval(function () {
        _this.loadDocument();
      }, window.plugin.sync.checkInterval);
    }

    // Replace local value if data is changed by others
    if (_this.isUpdatedByOthers()) {
      window.plugin.sync.logger!.log(_this.getFileName(), 'Updated by others, replacing content');
      const field: Record<string, any> = (_this.getHolder()[_this.fieldName] = {});
      for (const key in _this.map) {
        field[key] = _this.map[key];
      }
      if (_this.callback) _this.callback(_this.pluginName, _this.fieldName, null, true);
    }

    _this.initialized = true;
    _this.initializing = false;
    window.plugin.sync.logger!.log(_this.getFileName(), 'Data loaded');
    if (_this.callback) _this.callback();
    if (_this.initializedCallback) _this.initializedCallback(_this.pluginName, _this.fieldName);
  };

  // Stop the sync if any error occur and try to re-authorize
  const handleError = function (e: any) {
    let isNetworkError = e.type;
    const errorMessage = e.error !== undefined ? e.error.message : e.result.error.message;

    if (errorMessage === 'A network error occurred, and the request could not be completed.') {
      isNetworkError = true;
    }

    window.plugin.sync.logger!.log(_this.getFileName(), errorMessage);
    if (isNetworkError === true) {
      setTimeout(function () {
        _this.authorizer.authorize();
      }, 50 * 1000);
    } else if (e.status === 401) {
      // Unauthorized
      _this.authorizer.authorize();
    } else if (e.status === 404) {
      // Not found
      _this.forceFileSearch = true;
      _this.initFile();
      setTimeout(function () {
        _this.loadDocument();
      }, window.plugin.sync.checkInterval);
    }
  };

  this.dataStorage!.readFile(initializeFile, onFileLoaded, handleError);
};
// end RegisteredMap

// RegisteredPluginsFields
// Store RegisteredMap and handle initialization of RegisteredMap
window.plugin.sync.RegisteredPluginsFields = function (this: RegisteredPluginsFields, options: { authorizer: SyncAuthorizer }) {
  this.authorizer = options['authorizer'];
  this.pluginsfields = {};
  this.waitingInitialize = {};

  this.anyFail = false;

  this.initializeRegistered = this.initializeRegistered.bind(this);
  this.cleanWaitingInitialize = this.cleanWaitingInitialize.bind(this);
  this.initializeWorker = this.initializeWorker.bind(this);

  this.authorizer.addAuthCallback(this.initializeRegistered);
} as unknown as RegisteredPluginsFieldsConstructor;

window.plugin.sync.RegisteredPluginsFields.prototype.add = function (registeredMap) {
  const pluginName = registeredMap.pluginName;
  const fieldName = registeredMap.fieldName;
  this.pluginsfields[pluginName] = this.pluginsfields[pluginName] || {};

  if (this.pluginsfields[pluginName][fieldName]) return false;

  this.pluginsfields[pluginName][fieldName] = registeredMap;
  this.waitingInitialize[registeredMap.getFileName()] = registeredMap;

  this.initializeWorker();
};

window.plugin.sync.RegisteredPluginsFields.prototype.get = function (pluginName, fieldName) {
  if (!this.pluginsfields[pluginName]) return;
  return this.pluginsfields[pluginName][fieldName];
};

window.plugin.sync.RegisteredPluginsFields.prototype.initializeRegistered = function () {
  const _this = this;
  if (this.authorizer.isAuthed()) {
    const waitingInitialize = this.waitingInitialize;
    for (const key in waitingInitialize) {
      const map = waitingInitialize[key];
      if (!map.initializing && !map.initialized) {
        map.initialize(_this.cleanWaitingInitialize);
      }
    }
  }
};

window.plugin.sync.RegisteredPluginsFields.prototype.cleanWaitingInitialize = function () {
  const _this = this;

  const newWaitingInitialize: Record<string, RegisteredMap> = {};
  const waitingInitialize = this.waitingInitialize;
  for (const key in waitingInitialize) {
    const map = waitingInitialize[key];
    if (map.failed) _this.anyFail = true;
    if (map.initialized || map.failed) continue;
    newWaitingInitialize[map.getFileName()] = map;
  }
  this.waitingInitialize = newWaitingInitialize;
};

window.plugin.sync.RegisteredPluginsFields.prototype.initializeWorker = function () {
  const _this = this;

  this.cleanWaitingInitialize();
  window.plugin.sync.refreshPage();
  this.initializeRegistered();

  clearTimeout(this.timer);
  if (Object.keys(this.waitingInitialize).length > 0) {
    this.timer = setTimeout(function () {
      _this.initializeWorker();
    }, 10000);
  }
};
// end RegisteredPluginsFields

// DataManager
//
// assignIdCallback function format: function(id)
// allow you to assign the file/folder id elsewhere
//
// failedCallback function format: function()
// call when the file/folder couldn't create
window.plugin.sync.DataManager = function (this: SyncDataManager, options: { fileName: string; description: string }) {
  this.fileName = options['fileName'];
  this.description = options['description'];

  this.force = false;
  this.fileId = null;
  this.retryCount = 0;
  this.loadFileId();

  this.instances[this.fileName] = this;
} as unknown as SyncDataManagerConstructor;

window.plugin.sync.DataManager.prototype.instances = {};
window.plugin.sync.DataManager.prototype.RETRY_LIMIT = 2;
window.plugin.sync.DataManager.prototype.MIMETYPE_FOLDER = 'application/vnd.google-apps.folder';
window.plugin.sync.DataManager.prototype.parentName = 'IITC-SYNC-DATA-V3';
window.plugin.sync.DataManager.prototype.parentDescription = 'Store IITC sync data';

window.plugin.sync.DataManager.prototype.initialize = function (force, assignIdCallback, failedCallback) {
  this.force = force;
  // throw error if too many retry
  if (this.retryCount >= this.RETRY_LIMIT) {
    window.plugin.sync.logger!.log(this.fileName, 'Too many file operation');
    failedCallback();
    return;
  }
  if (this.force) this.retryCount++;

  this.initParent(assignIdCallback, failedCallback);
};

window.plugin.sync.DataManager.prototype.initFile = function (assignIdCallback, failedCallback) {
  // If not force search and have cached fileId, return the fileId
  if (!this.force && this.fileId) {
    assignIdCallback(this.fileId);
    return;
  }

  const _this = this;

  const handleFileId = function (id: string) {
    _this.fileId = id;
    _this.saveFileId();
    assignIdCallback(id);
  };

  const handleFailed = function (resp: any) {
    _this.fileId = null;
    _this.saveFileId();
    window.plugin.sync.logger!.log(_this.fileName, 'File operation failed: ' + (resp.error || 'unknown error'));
    failedCallback(resp);
  };

  const createCallback = function (response: any) {
    if (response.result.id) {
      handleFileId(response.result.id); // file created
    } else {
      handleFailed(response); // could not create file
    }
  };

  const searchCallback = function (resp: any) {
    if (resp.result.files.length !== 0) {
      handleFileId(resp.result.files[0].id); // file found
    } else if (resp.result.files.length === 0) {
      _this.createFile(createCallback); // file not found, create file
    } else {
      handleFailed(resp); // Error
    }
  };
  this.searchFile(searchCallback);
};

window.plugin.sync.DataManager.prototype.initParent = function (assignIdCallback, failedCallback) {
  const _this = this;

  // If not force search and have cached parentFolderID, skip this step
  if (window.plugin.sync.parentFolderID) {
    return _this.initFile(assignIdCallback, failedCallback);
  }

  const parentAssignIdCallback = function (id: string) {
    window.plugin.sync.parentFolderID = id;
    window.plugin.sync.logger!.log('all', 'Parent folder success initialized');
    if (window.plugin.sync.parentFolderIDrequested) {
      window.plugin.sync.parentFolderIDrequested = false;
      return;
    }
    _this.initFile(assignIdCallback, failedCallback);
  };

  const parentFailedCallback = function (resp: any) {
    window.plugin.sync.parentFolderID = null;
    window.plugin.sync.parentFolderIDrequested = false;
    window.plugin.sync.logger!.log('all', 'Create folder operation failed: ' + (resp.error || 'unknown error'));
    failedCallback(resp);
  };

  // Several plugins at the same time has requested to create a folder
  if (!window.plugin.sync.parentFolderID && window.plugin.sync.parentFolderIDrequested) {
    return;
  }

  window.plugin.sync.parentFolderIDrequested = true;

  window.gapi.client.load('drive', 'v3').then(
    function () {
      window.gapi.client.drive.files.list({ q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false" }).then(function (files: any) {
        const directory = files.result.files;

        if (!directory.length) {
          window.gapi.client.drive.files
            .create({
              resource: { name: _this.parentName, description: _this.parentDescription, mimeType: _this.MIMETYPE_FOLDER },
            })
            .then(function (res: any) {
              parentAssignIdCallback(res.result.id);
            });
        } else {
          parentAssignIdCallback(directory[0].id);
        }
      });
    },
    function (reason: any) {
      parentFailedCallback(reason);
    }
  );
};

window.plugin.sync.DataManager.prototype.createFile = function (callback) {
  const _this = this;

  window.gapi.client.load('drive', 'v3').then(function () {
    window.gapi.client.drive.files
      .create({
        fields: 'id',
        resource: { name: _this.fileName, description: _this.description, parents: [window.plugin.sync.parentFolderID] },
      })
      .then(callback);
  });
};

window.plugin.sync.DataManager.prototype.readFile = function (needInitializeFileCallback, onFileLoadedCallback, handleError) {
  const _this = this;

  window.gapi.client.load('drive', 'v3').then(
    function () {
      window.gapi.client.drive.files.get({ fileId: _this.fileId, alt: 'media' }).then(
        function (response: any) {
          const res = response.result;
          if (res) {
            onFileLoadedCallback(res);
          } else {
            needInitializeFileCallback();
          }
        },
        function (reason: any) {
          handleError(reason);
        }
      );
    },
    function (reason: any) {
      handleError(reason);
    }
  );
};

window.plugin.sync.DataManager.prototype.saveFile = function (data) {
  const _this = this;

  window.gapi.client.load('drive', 'v3').then(function () {
    window.gapi.client
      .request({
        path: '/upload/drive/v3/files/' + _this.fileId,
        method: 'PATCH',
        params: { uploadType: 'media' },
        body: JSON.stringify(data),
      })
      .execute();
  });
};

window.plugin.sync.DataManager.prototype.searchFile = function (callback) {
  const _this = this;
  window.gapi.client.load('drive', 'v3').then(function () {
    window.gapi.client.drive.files.list(_this.getSearchOption()).execute(callback);
  });
};

window.plugin.sync.DataManager.prototype.getSearchOption = function () {
  const q = `name = "${this.fileName}" and trashed = false and "${window.plugin.sync.parentFolderID}" in parents`;
  return { q: q };
};

window.plugin.sync.DataManager.prototype.localStorageKey = function () {
  return 'sync-file-' + this.fileName;
};

window.plugin.sync.DataManager.prototype.saveFileId = function () {
  if (this.fileId) {
    localStorage[this.localStorageKey()] = this.fileId;
  } else {
    localStorage.removeItem(this.localStorageKey());
  }
};

window.plugin.sync.DataManager.prototype.loadFileId = function () {
  const storedFileId = localStorage[this.localStorageKey()];
  if (storedFileId) this.fileId = storedFileId;
};
// end DataManager

// Authorizer
// authorize user's google account
window.plugin.sync.Authorizer = function (this: SyncAuthorizer, options: { authCallback: (() => void) | Array<() => void> }) {
  this.authCallback = options['authCallback'];
  this.authorizing = false;
  this.authorized = false;
  this._userInitiatedAuth = false;
  this.isAuthed = this.isAuthed.bind(this);
  this.isAuthorizing = this.isAuthorizing.bind(this);
  this.authorize = this.authorize.bind(this);
} as unknown as SyncAuthorizerConstructor;

window.plugin.sync.Authorizer.prototype.API_KEY = 'AIzaSyBeVNFEHh35baf5y9miCjaw43L61BTeyhg';
window.plugin.sync.Authorizer.prototype.DISCOVERY_DOCS = ['https://www.googleapis.com/discovery/v1/apis/drive/v3/rest'];
window.plugin.sync.Authorizer.prototype.CLIENT_ID = '1099227387115-osrmhfh1i6dto7v7npk4dcpog1cnljtb.apps.googleusercontent.com';
window.plugin.sync.Authorizer.prototype.SCOPES = 'https://www.googleapis.com/auth/drive.file';

window.plugin.sync.Authorizer.prototype.isAuthed = function () {
  return this.authorized;
};

window.plugin.sync.Authorizer.prototype.isAuthorizing = function () {
  return this.authorizing;
};
window.plugin.sync.Authorizer.prototype.addAuthCallback = function (callback) {
  if (typeof this.authCallback === 'function') this.authCallback = [this.authCallback];
  (this.authCallback as Array<() => void>).push(callback);
};

window.plugin.sync.Authorizer.prototype.authComplete = function () {
  this.authorizing = false;
  if (this.authCallback) {
    if (typeof this.authCallback === 'function') this.authCallback();
    if (this.authCallback instanceof Array && this.authCallback.length > 0) {
      // as many as there are now: one added meanwhile is not called this time
      const callbacks = this.authCallback;
      for (let ind = 0, length = callbacks.length; ind < length; ind++) {
        const func = callbacks[ind];
        func();
      }
    }
  }
};

window.plugin.sync.Authorizer.prototype.updateSigninStatus = function (self, isSignedIn) {
  self.authorizing = false;
  if (isSignedIn) {
    self.authorized = true;
    window.plugin.sync.logger!.log('all', 'Authorized');
    self.authComplete();
  } else {
    self.authorized = false;
    window.plugin.sync.logger!.log('all', 'Not authorized');
    if (self._userInitiatedAuth) {
      self._userInitiatedAuth = false;
      window.gapi.auth2.getAuthInstance().signIn();
    }
  }
};

window.plugin.sync.Authorizer.prototype.authorize = function () {
  this.authorizing = true;
  this.authorized = false;
  this._userInitiatedAuth = true;
  const self = this;

  window.gapi.client
    .init({
      apiKey: this.API_KEY,
      discoveryDocs: this.DISCOVERY_DOCS,
      client_id: this.CLIENT_ID,
      scope: this.SCOPES,
    })
    .then(function () {
      // Listen for sign-in state changes.
      window.gapi.auth2.getAuthInstance().isSignedIn.listen((signedIn: boolean) => {
        self.updateSigninStatus(self, signedIn);
      });

      // Handle the initial sign-in state.
      self.updateSigninStatus(self, window.gapi.auth2.getAuthInstance().isSignedIn.get());
    });
};

// end Authorizer

// Logger
window.plugin.sync.Logger = function (this: SyncLogger, options: { logLimit?: number; logUpdateCallback?: (logs: string) => void }) {
  this.logLimit = options['logLimit']!;
  this.logUpdateCallback = options['logUpdateCallback'];
  this.logs = {};
  this.log = this.log.bind(this);
  this.getLogs = this.getLogs.bind(this);
} as unknown as SyncLoggerConstructor;

window.plugin.sync.Logger.prototype.log = function (filename, message) {
  const entity = { time: new Date(), message: message };

  if (filename === 'all') {
    Object.keys(this.logs).forEach((key) => {
      this.logs[key] = entity;
    });
  } else {
    this.logs[filename] = entity;
  }

  if (this.logUpdateCallback) this.logUpdateCallback(this.getLogs());
};

window.plugin.sync.Logger.prototype.getLogs = function () {
  let allLogs = '';
  Object.keys(this.logs).forEach((key) => {
    const value = this.logs[key];
    allLogs +=
      `<div class="sync-log-block">` +
      `<p class="sync-log-file">${key}:</p>` +
      `<p class="sync-log-message">${value.message} (${value.time.toLocaleTimeString()})</p>` +
      `</div>`;
  });

  return allLogs;
};

// end Logger

// http://stackoverflow.com/a/8809472/2322660
// http://stackoverflow.com/a/7221797/2322660
// With format fixing: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx where y in [8,9,a,b]
window.plugin.sync.generateUUID = function () {
  if (window.crypto && window.crypto.getRandomValues) {
    const buf = new Uint16Array(8);
    window.crypto.getRandomValues(buf);
    const S4 = function (num: number) {
      const ret = num.toString(16);
      return '000'.substring(0, 4 - ret.length) + ret;
    };
    const yxxx = function (num: number) {
      return (num & 0x3fff) | 0x8000;
    };
    return S4(buf[0]) + S4(buf[1]) + '-' + S4(buf[2]) + '-4' + S4(buf[3]).substring(1) + '-' + S4(yxxx(buf[4])) + '-' + S4(buf[5]) + S4(buf[6]) + S4(buf[7]);
  } else {
    let d = new Date().getTime();
    const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = ((d + Math.random() * 16) % 16) | 0;
      d = Math.floor(d / 16);
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
    return uuid;
  }
};

window.plugin.sync.storeLocal = function (mapping) {
  // the fields are named by the mapping
  if (typeof (window.plugin.sync as any)[mapping.field] !== 'undefined' && (window.plugin.sync as any)[mapping.field] !== null) {
    localStorage[mapping.key] = JSON.stringify((window.plugin.sync as any)[mapping.field]);
  } else {
    localStorage.removeItem(mapping.key);
  }
};

window.plugin.sync.loadLocal = function (mapping) {
  const objectJSON = localStorage[mapping.key];
  if (!objectJSON) return;
  let obj;
  try {
    obj = JSON.parse(objectJSON);
  } catch {
    console.warn('[sync] Error parsing local data. Ignore');
    console.warn(objectJSON);
    return;
  }
  (window.plugin.sync as any)[mapping.field] = mapping.convertFunc ? mapping.convertFunc(obj) : obj;
};

window.plugin.sync.loadUUID = function () {
  window.plugin.sync.loadLocal(window.plugin.sync.KEY_UUID);
  if (!window.plugin.sync.uuid) {
    window.plugin.sync.uuid = window.plugin.sync.generateUUID();
    window.plugin.sync.storeLocal(window.plugin.sync.KEY_UUID);
  }
};

// draws the Sync page of the options window again, if it is open, and updates its toolbox shortcut
window.plugin.sync.refreshPage = () => {
  IITC.options.refresh('sync');
};

// who is signed in, as the Sync page says it
window.plugin.sync.accountText = () => {
  const authorizer = window.plugin.sync.authorizer!;
  if (!authorizer.isAuthed()) return authorizer.isAuthorizing() ? 'Signing in…' : 'Not signed in';
  try {
    return 'Signed in as ' + window.gapi.auth2.getAuthInstance().currentUser.get().getBasicProfile().getEmail();
  } catch {
    return 'Signed in';
  }
};

/**
 * The last status of each synced file, for the Sync page; files whose sync failed are marked
 *
 * @returns {Array<Object>} Entries of a `list` block
 */
window.plugin.sync.fileItems = () => {
  const failed = new Set<string>();
  Object.values(window.plugin.sync.registeredPluginsFields?.pluginsfields ?? {}).forEach((fields) => {
    Object.values(fields).forEach((registeredMap) => {
      if (registeredMap.failed) failed.add(registeredMap.getFileName());
    });
  });
  return Object.entries(window.plugin.sync.logger!.logs).map(([file, entry]) => ({
    title: file,
    sub: `${entry.message} (${entry.time.toLocaleTimeString()})`,
    state: failed.has(file) ? ('error' as const) : undefined,
  }));
};

window.plugin.sync.signOut = function () {
  return window.gapi.auth2
    .getAuthInstance()
    .signOut()
    .then(function () {
      window.plugin.sync.authorizer!.authorized = false;
      window.plugin.sync.authorizer!.authorizing = false;

      window.plugin.sync.stopAllIntervals();

      window.plugin.sync.parentFolderID = null;
      window.plugin.sync.parentFolderIDrequested = false;

      window.plugin.sync.logger!.log('all', 'Signed out');
      window.plugin.sync.refreshPage();
    });
};

window.plugin.sync.stopAllIntervals = function () {
  const fields = window.plugin.sync.registeredPluginsFields;
  if (!fields || !fields.pluginsfields) return;

  for (const pluginName in fields.pluginsfields) {
    const fieldMap = fields.pluginsfields[pluginName];
    for (const fieldName in fieldMap) {
      const registeredMap = fieldMap[fieldName];
      if (registeredMap.intervalID) {
        clearInterval(registeredMap.intervalID);
        registeredMap.intervalID = null;
      }
      registeredMap.initialized = false;
      registeredMap.initializing = false;
      registeredMap.failed = false;
      registeredMap.forceFileSearch = true;
    }
  }

  for (const pluginName in fields.pluginsfields) {
    const fieldMap = fields.pluginsfields[pluginName];
    for (const fieldName in fieldMap) {
      const registeredMap = fieldMap[fieldName];
      fields.waitingInitialize[registeredMap.getFileName()] = registeredMap;
    }
  }

  fields.anyFail = false;
};

window.plugin.sync.registerOptions = () => {
  IITC.options.register('sync', {
    title: 'Sync',
    // red while signed out or after a failure
    shortcut: () => ({
      class: !window.plugin.sync.authorizer?.isAuthed() || window.plugin.sync.registeredPluginsFields?.anyFail ? 'sync-show-dialog-error' : '',
    }),
    blocks: [
      {
        type: 'action',
        title: 'Google account',
        description: () => (window.plugin.sync.authorizer!.isAuthorizing() ? 'Signing in…' : 'Sync keeps plugin data in your Google Drive'),
        button: 'Sign in',
        visible: () => !window.plugin.sync.authorizer!.isAuthed(),
        enabled: () => !window.plugin.sync.authorizer!.isAuthorizing(),
        action: () => window.plugin.sync.authorizer!.authorize(),
      },
      {
        type: 'action',
        title: 'Google account',
        description: () => window.plugin.sync.accountText(),
        button: 'Sign out',
        visible: () => window.plugin.sync.authorizer!.isAuthed(),
        action: () => window.plugin.sync.signOut(),
      },
      { type: 'heading', title: 'Files' },
      { type: 'text', text: 'Nothing synced yet', visible: () => !Object.keys(window.plugin.sync.logger!.logs).length },
      { type: 'list', items: () => window.plugin.sync.fileItems() },
    ],
  });
};

window.plugin.sync.setupCSS = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.innerHTML =
    '.sync-show-dialog-error {\
            color: #FF2222;\
          }';
  document.head.append(style);
};

const setup = function () {
  window.plugin.sync.logger = new window.plugin.sync.Logger({ logLimit: 10, logUpdateCallback: window.plugin.sync.refreshPage });
  window.plugin.sync.loadUUID();
  window.plugin.sync.setupCSS();

  window.plugin.sync.authorizer = new window.plugin.sync.Authorizer({
    authCallback: [window.plugin.sync.refreshPage],
  });
  window.plugin.sync.registerOptions();
  window.plugin.sync.registeredPluginsFields = new window.plugin.sync.RegisteredPluginsFields({
    authorizer: window.plugin.sync.authorizer,
  });

  const GOOGLEAPI = 'https://apis.google.com/js/api.js';
  // a script element, as jQuery's getScript used for a script of another site; it goes once loaded
  const script = document.createElement('script');
  script.src = GOOGLEAPI;
  script.addEventListener('load', function () {
    script.remove();
    window.gapi.load('client:auth2', window.plugin.sync.authorizer!.authorize);
  });
  script.addEventListener('error', function () {
    script.remove();
  });
  document.head.append(script);

  pendingRegistrations.splice(0).forEach((args) => window.plugin.sync.registerMapForSync(...args));

  // lets plugins that ran before this one was loaded register their fields
  window.runHooks('pluginSyncReady');
};

setup.priority = 'high';
