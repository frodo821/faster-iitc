/**
 * @file Manages the display of different panes of the IITC interface.
 * @module panes
 */

declare global {
  interface Window {
    /** The id of the pane shown: `map`, `info`, a chat channel, or a pane of a plugin. */
    currentPane: string;
    _setActiveTab(id: string): void;
    _applyPane(id: string): void;
    show(id: string): void;
    hideall(): void;
  }
}

/**
 * Tracks the currently active pane.
 * @type {string}
 * @member currentPane
 */
window.currentPane = '';

/**
 * Marks a pane or chat channel as the active tab in the chat controls.
 *
 * @function _setActiveTab
 * @param {string} id - The ID of the pane.
 */
window._setActiveTab = function (id: string) {
  document.querySelector('#chatcontrols .active')?.classList.remove('active');
  document.querySelector(`#chatcontrols a[data-channel='${id}']`)?.classList.add('active');
};

/**
 * Shows the elements a pane consists of and marks its tab in the chat controls.
 * A comm channel is handed over to IITC.chat, which renders and marks it itself.
 *
 * @function _applyPane
 * @param {string} id - The ID of the pane to apply.
 */
window._applyPane = function (id: string) {
  if (IITC.chat.getChannelDesc(id)) {
    IITC.chat.show(id);
    return;
  }

  switch (id) {
    case 'map': {
      const map = document.getElementById('map');
      if (map) {
        map.style.visibility = 'visible';
        map.style.opacity = '1';
      }
      IITC.statusbar.show();
      for (const select of document.querySelectorAll<HTMLElement>('#portal_highlight_select, #farm_level_select')) select.style.display = '';
      window._setActiveTab(id);
      break;
    }
    case 'info': {
      const scrollwrapper = document.getElementById('scrollwrapper');
      if (scrollwrapper) scrollwrapper.style.display = '';
      IITC.portal.display.resetScroll();
      window._setActiveTab(id);
      break;
    }
  }
};

/**
 * Shows a specified pane and hides others.
 *
 * @function show
 * @param {string} id - The ID of the pane to show.
 */
window.show = function (id: string) {
  const changed = window.currentPane !== id;
  window.currentPane = id;

  if (changed) {
    window.hideall();
    window.runHooks('paneChanged', id);
  }

  window._applyPane(id);
};

/**
 * Hides all panes and related elements.
 *
 * @function hideall
 */
window.hideall = function () {
  for (const element of document.querySelectorAll<HTMLElement>('#chatcontrols, #chat, #chatinput, #scrollwrapper, #portal_highlight_select')) {
    element.style.display = 'none';
  }
  IITC.statusbar.hide();
  const farmLevelSelect = document.getElementById('farm_level_select');
  if (farmLevelSelect) farmLevelSelect.style.display = 'none';
  const map = document.getElementById('map');
  if (map) {
    map.style.visibility = 'hidden';
    map.style.opacity = '0';
  }
  IITC.popover.close();
};
