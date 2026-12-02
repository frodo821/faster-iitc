/**
 * Namespace for portal highlighters: registering, switching and applying portal highlight styles.
 *
 * @memberof IITC.portal
 * @namespace highlighter
 */

import type { PortalMarker } from './portal_marker';

/** What a highlighter gets: the portal marker to style, with `portal.setStyle(...)` or by returning a style. */
export interface HighlightData {
  portal: PortalMarker;
}

/** The old form of a highlighter: only its highlight function. */
export type HighlightCallback = (data: HighlightData) => L.PathOptions | void;

/** A portal highlighter, as plugins add it. */
export interface Highlighter {
  highlight: HighlightCallback;
  /** called with true when the highlighter is chosen, and with false when another one is */
  setSelected?(selected: boolean): void;
}

declare global {
  interface IITCPortalHighlighter {
    add(name: string, data: Highlighter | HighlightCallback): void;
    updateControl(): void;
    change(name: string): void;
    highlight(p: PortalMarker): L.PathOptions | void;
    resetAll(): void;
  }

  interface IITCPortal {
    highlighter: IITCPortalHighlighter;
  }

  interface Window {
    /** the highlighters by name, null until one is added */
    _highlighters: Record<string, Highlighter> | null;
    /** the name of the current highlighter, kept in localStorage.portal_highlighter */
    _current_highlighter: string | undefined;
    _no_highlighter: string;
    // legacy names of the IITC.portal.highlighter functions
    addPortalHighlighter: IITCPortalHighlighter['add'];
    updatePortalHighlighterControl: IITCPortalHighlighter['updateControl'];
    changePortalHighlights: IITCPortalHighlighter['change'];
    highlightPortal: IITCPortalHighlighter['highlight'];
    resetHighlightedPortals: IITCPortalHighlighter['resetAll'];
  }
}

// an object mapping highlighter names to the object containing callback functions
window._highlighters = null;

// the name of the current highlighter
window._current_highlighter = localStorage.portal_highlighter;

window._no_highlighter = 'No Highlights';

/**
 * Adds a new portal highlighter to map. The highlighter is a function that will be called for each portal.
 *
 * @memberof IITC.portal.highlighter
 * @param {string} name - The name of the highlighter.
 * @param {Function} data - The callback function for the highlighter.
 *                          This function receives data about the portal and decides how to highlight it.
 */
const add = function (name: string, data: Highlighter | HighlightCallback) {
  if (window._highlighters === null) {
    window._highlighters = {};
  }

  // old-format highlighters just passed a callback function. this is the same as just a highlight method
  if (!(data as Highlighter).highlight) {
    data = { highlight: data as HighlightCallback };
  }

  window._highlighters[name] = data as Highlighter;

  if (window.isApp && window.app.addPortalHighlighter) window.app.addPortalHighlighter(name);

  if (window._current_highlighter === undefined) {
    window._current_highlighter = name;
  }

  if (window._current_highlighter === name) {
    if (window.isApp && window.app.setActiveHighlighter) window.app.setActiveHighlighter(name);

    // call the setSelected callback
    if (window._highlighters[window._current_highlighter].setSelected) {
      window._highlighters[window._current_highlighter].setSelected!(true);
    }
  }
  IITC.portal.highlighter.updateControl();
};

/**
 * Updates the portal highlighter dropdown list, recreating the dropdown list of available highlighters.
 *
 * @memberof IITC.portal.highlighter
 */
const updateControl = function () {
  if (window.isApp && window.app.addPortalHighlighter) {
    document.getElementById('portal_highlight_select')?.remove();
    return;
  }

  if (window._highlighters !== null) {
    let select = document.getElementById('portal_highlight_select') as HTMLSelectElement | null;
    if (!select) {
      select = document.createElement('select');
      select.id = 'portal_highlight_select';
      select.addEventListener('change', function () {
        IITC.portal.highlighter.change(this.value);
      });
      document.body.append(select);

      const topLeft = document.querySelector<HTMLElement>('.leaflet-top.leaflet-left');
      if (topLeft) topLeft.style.paddingTop = '20px';
      const scaleLine = document.querySelector<HTMLElement>('.leaflet-control-scale-line');
      if (scaleLine) scaleLine.style.marginTop = '25px';
    }
    select.innerHTML = '';

    const addOption = (value: string) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      select!.append(option);
    };

    addOption(window._no_highlighter);
    Object.keys(window._highlighters)
      .sort()
      .forEach((name) => addOption(name));

    select.value = window._current_highlighter!;
  }
};

/**
 * Changes the current portal highlights based on the selected highlighter.
 *
 * @memberof IITC.portal.highlighter
 * @param {string} name - The name of the highlighter to be applied.
 */
const change = function (name: string) {
  // first call any previous highlighter select callback
  if (window._current_highlighter && window._highlighters![window._current_highlighter] && window._highlighters![window._current_highlighter].setSelected) {
    window._highlighters![window._current_highlighter].setSelected!(false);
  }

  window._current_highlighter = name;
  if (window.isApp && window.app.setActiveHighlighter) window.app.setActiveHighlighter(name);

  // now call the setSelected callback for the new highlighter
  if (window._current_highlighter && window._highlighters![window._current_highlighter] && window._highlighters![window._current_highlighter].setSelected) {
    window._highlighters![window._current_highlighter].setSelected!(true);
  }

  IITC.portal.highlighter.resetAll();
  localStorage.portal_highlighter = name;
};

/**
 * Applies the currently active highlighter to a specific portal.
 * This function is typically called for each portal on the map.
 *
 * @memberof IITC.portal.highlighter
 * @param {Object} p - The portal object to be highlighted.
 */
const highlight = function (p: PortalMarker) {
  if (window._highlighters !== null && window._highlighters[window._current_highlighter!] !== undefined) {
    return window._highlighters[window._current_highlighter!].highlight({ portal: p });
  }
};

/**
 * Resets the highlighting of all portals, returning them to their default style.
 *
 * @memberof IITC.portal.highlighter
 */
const resetAll = function () {
  Object.entries<PortalMarker>(window.portals).forEach(([guid, portal]) => {
    IITC.portal.marker.setStyle(portal, guid === window.selectedPortal);
  });
};

IITC.portal.highlighter = {
  add,
  updateControl,
  change,
  highlight,
  resetAll,
};

// Map of legacy global names to their new names within IITC.portal.highlighter
const legacyHighlighterMappings = {
  addPortalHighlighter: 'add',
  updatePortalHighlighterControl: 'updateControl',
  changePortalHighlights: 'change',
  highlightPortal: 'highlight',
  resetHighlightedPortals: 'resetAll',
};

IITC.registerLegacyAliases(IITC.portal.highlighter, legacyHighlighterMappings);
