/**
 * @file This file contains the main JavaScript code for the app, including utility functions,
 *       app-specific behaviors, and integration with the Android environment.
 * @module app
 */

import type { LayerChooser } from './layerchooser';
import type { MapStatusData, StatusResonator } from './statusbar';

/**
 * The bridge the IITC app gives the page as `app` (formerly `android`). Each method is there only where the app
 * has it, so core checks for it first.
 */
export interface AppBridge {
  addPane?(name: string, label: string, icon?: string): void;
  showZoom?(): boolean;
  setLayers?(baseLayers: string, overlayLayers: string): void;
  dialogOpened?(id: string, open: boolean): void;
  dialogFocused?(id: string): void;
  spinnerEnabled?(enabled: boolean): void;
  switchToPane?(id: string): void;
  setMapDarkMode?(isDark: boolean): void;
  copy?(text: string): void;
  intentPosLink?(lat: number, lng: number, zoom: number, title: string, isPortal: boolean, guid?: string): void;
  shareString?(text: string): void;
  setPermalink?(href: string): void;
  bootFinished?(): void;
  addPortalHighlighter?(name: string): void;
  setActiveHighlighter?(name: string): void;
  setProgress?(progress: number): void;
  setPortalStatus?(
    guid: string | null,
    team: string | null,
    level: number | null,
    title: string | null,
    health: number | null,
    resonators: (StatusResonator | null)[] | null,
    levelColor: string | null,
    isLoading: boolean
  ): void;
  /** the selected portal as JSON, `null` when none is */
  setPortalStatusJson?(json: string): void;
  setMapStatus?(portalLevels: MapStatusData['portalLevels'], mapStatus: MapStatusData['mapStatus'], requests: MapStatusData['requests']): void;
  setMapStatusJson?(json: string): void;
  saveFile?(filename: string, type: string, content: string): void;
  reloadIITC?(clearCache?: boolean): void;
  getVersionName?(): string;
  getVersionCode?(): number;
}

declare global {
  interface Window {
    /** whether IITC runs in the IITC app */
    isApp: boolean;
    /** the bridge of the app, where it runs in one */
    app: AppBridge;
    /** @deprecated the former name of window.app */
    android: AppBridge;
    /** true where the app shows panes: then it has addPane */
    useAppPanes(): this is AppPanesWindow;
    /** @deprecated use window.useAppPanes */
    useAndroidPanes(): boolean;
    /** @deprecated read files with L.FileListLoader; in the app only */
    requestFile?(callback: (filename: string, content: string | ArrayBuffer | null) => void): void;
    runOnAppBeforeBoot(): void;
    runOnAppAfterBoot(): void;
  }
}

// the `load` event of L.FileListLoader, for each file read
type FileLoadEvent = L.LeafletEvent & { file: File; reader: FileReader };

// the window where the app shows panes, with addPane
type AppPanesWindow = { app: AppBridge & Required<Pick<AppBridge, 'addPane'>> };

// the bridge the app puts on the page, under its present and its former name
declare const app: AppBridge | undefined;
declare const android: AppBridge | undefined;

/**
 * Global flag indicating whether the app is running as a standalone app or within a browser.
 * @type {boolean}
 * @memberof module:app
 */
const isApp = typeof app !== 'undefined' || typeof android !== 'undefined';
window.isApp = isApp;

/**
 * Determines whether to use the interface for mobile devices depending on the application environment and device type.
 *
 * @function useAppPanes
 * @returns {boolean} Returns true if app panes should be used, false otherwise.
 */
window.useAppPanes = function (): this is AppPanesWindow {
  // isSmartphone is important to disable panes in desktop mode
  // as it always was: whatever of these is falsy first, else what isSmartphone says
  return (isApp && window.app.addPane && IITC.utils.isSmartphone()) as boolean;
};
window.useAndroidPanes = window.useAppPanes; // compatibility

if (isApp) {
  if (typeof app === 'undefined') {
    // compatibility
    window.app = window.android;
  } else {
    window.android = window.app;
  }

  window.requestFile = function (callback) {
    // deprecated
    L.FileListLoader.loadFiles().on('load', function (e) {
      callback((e as FileLoadEvent).file.name, (e as FileLoadEvent).reader.result);
    });
  };
}

/**
 * Returns a function, that, as long as it continues to be invoked, will not be triggered.
 * The function will be called after it stops being called for N milliseconds.
 * source: https://gist.github.com/nmsdvid/8807205#gistcomment-2641356
 *
 * @function debounce
 * @param {Function} callback - The function to debounce.
 * @param {number} time - The debounce time in milliseconds.
 * @returns {Function} Returns a debounced version of the given function.
 */
function debounce<A extends unknown[]>(callback: (...args: A) => void, time: number) {
  let timeout: ReturnType<typeof setTimeout> | null | undefined;
  return function (this: unknown, ...args: A) {
    if (timeout) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(() => {
      timeout = null;
      callback.apply(this, args);
    }, time);
  };
}

// the parts of L.Control.Layers that @types/leaflet leaves out
interface LayersPrototype {
  _update(this: LayerChooser, ...args: unknown[]): LayerChooser;
}

function extendLayerChooser() {
  if (window.app.setLayers) {
    // hook some additional code into the LayerControl so it's easy for the mobile app to interface with it
    window.LayerChooser.include({
      _setAppLayers: debounce(function (this: LayerChooser) {
        const l = this.getLayers();
        window.app.setLayers!(JSON.stringify(l.baseLayers), JSON.stringify(l.overlayLayers));
      }, 1000),

      setLabel: (function (setLabel: LayerChooser['setLabel']) {
        return function (this: LayerChooser) {
          this._setAppLayers!();
          // eslint-disable-next-line prefer-rest-params -- passes on all it is given, as the arity stays 0
          return setLabel.apply(this, arguments as unknown as Parameters<LayerChooser['setLabel']>);
        };
      })(window.LayerChooser.prototype.setLabel),

      _update: function () {
        this._setAppLayers!();
        // eslint-disable-next-line prefer-rest-params -- passes on all it is given, as the arity stays 0
        return (L.Control.Layers.prototype as unknown as LayersPrototype)._update.apply(this, arguments as unknown as unknown[]);
      },
    });
  }
}

window.runOnAppBeforeBoot = function () {
  if (!isApp) {
    return;
  }

  if (window.app.showZoom) {
    IITC.map.options.zoomControl = window.app.showZoom();
  }

  extendLayerChooser();

  // add jquery listeners ******************************************************
  if (window.app.dialogOpened && window.app.dialogFocused) {
    $(document.body).on({
      // hints for iitc mobile
      dialogopen: function (e) {
        const id = $(e.target).data('id');
        window.app.dialogOpened!(id, true);
      },
      dialogclose: function (e) {
        const id = $(e.target).data('id');
        window.app.dialogOpened!(id, false);
      },
      dialogfocus: function (e) {
        const id = $(e.target).data('id');
        window.app.dialogFocused!(id);
      },
    });
  }
  // notify app that a select spinner is enabled.
  // this disables javascript injection on app's side.
  // if app is not notified, the spinner closes on the next JS call
  if (window.app.spinnerEnabled) {
    // delegated to the selects, skipping those jQuery skipped: disabled ones, and clicks of other buttons
    document.body.addEventListener('click', function (event) {
      const select = (event.target as Element).closest('select');
      if (select && !select.disabled && !(event.button >= 1)) {
        window.app.spinnerEnabled!(true);
      }
    });
  }

  // add iitc hooks ************************************************************
  if (window.app.switchToPane) {
    window.addHook('paneChanged', function (name: string) {
      // https://stackoverflow.com/a/59158952/2520247
      window.app.switchToPane!(name);
    });
  }

  // forward the base map theme (light/dark) to the app
  if (window.app.setMapDarkMode) {
    window.addHook('baseLayerChanged', function (data: { isDark: boolean }) {
      window.app.setMapDarkMode!(data.isDark);
    });
  }

  // overwrite some functions **************************************************
  if (window.app.copy) {
    window.androidCopy = function (text: string) {
      window.app.copy!(text);
      return false;
    };
  }

  if (window.app.intentPosLink) {
    IITC.portal.display.renderUrl = function (lat, lng, title, guid) {
      // one share link option - and the app provides an interface to share the URL,
      // share as a geo: intent (navigation via google maps), etc

      // bound through jQuery: a jQuery click on a link runs the jQuery handlers only
      const shareLink = $('<a>')
        .text('Share portal')
        .on('click', function () {
          window.app.intentPosLink!(lat, lng, window.map.getZoom(), title, true, guid);
        });
      $('.linkdetails').append($('<aside>').append(shareLink));
    };
  }
};

window.runOnAppAfterBoot = function () {
  if (!isApp) {
    return;
  }

  if (window.app.intentPosLink) {
    // bound through jQuery, as the share link above
    $('#permalink').on('click', function (e) {
      e.preventDefault();
      const center = window.map.getCenter();
      window.app.intentPosLink!(center.lat, center.lng, window.map.getZoom(), 'Selected map view', false);
    });
  }

  // add leaflet listeners *****************************************************
  if (window.app.setPermalink) {
    const setAppPermalink = function () {
      const p = window.selectedPortal && window.portals[window.selectedPortal];
      const href = IITC.portal.display.makePermalink(p ? p.getLatLng() : undefined, {
        fullURL: true,
        includeMapView: true,
      });
      window.app.setPermalink!(href);
    };

    window.map.on('moveend', setAppPermalink);
    window.addHook('portalSelected', setAppPermalink);
  }

  // hide layer chooser if booted with the iitcm app
  if (window.app.setLayers) {
    for (const control of document.querySelectorAll<HTMLElement>('.leaflet-control-layers')) {
      control.style.display = 'none';
    }
  }

  /* !!This block is commented out as it's unlikely that we still need this workaround
  //
  // for some reason, leaflet misses the WebView size being set at startup on IITC Mobile
  // create a short timer that checks for this issue
  setTimeout(function () { map.invalidateSize(); }, 0.2*1000);
  */

  if (window.app.bootFinished) {
    window.app.bootFinished();
  }
};
