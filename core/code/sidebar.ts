/**
 * @file This file provides functions for working with the sidebar.
 * @module sidebar
 */

import type { PortalDetailLoadedData } from './portal_details';
import type { PermalinkOptions } from './portal_display';
import type { PortalMarker } from './portal_marker';

/** `window.PLAYER`: the agent, as the Intel page gives it, and the fields setupPlayerStat adds. */
interface Player {
  nickname: string;
  team: string;
  verified_level: number;
  ap: string;
  min_ap_for_current_level: string;
  min_ap_for_next_level: string;
  energy: number;
  xm_capacity: string;
  available_invites: number;
  /** added by setupPlayerStat: the verified level */
  level: number;
  /** added by setupPlayerStat: matches the nickname as a word */
  nickMatcher: RegExp;
}

declare global {
  interface Window {
    PLAYER: Player;
    setupSidebar(): void;
    setupPlayerStat(): void;
  }
}

/**
 * Sets up the sidebar, including player stats, toggle button, large image preview, etc.
 *
 * @function setupSidebar
 */
window.setupSidebar = function () {
  window.setupStyles();
  window.setupPlayerStat();
  setupSidebarToggle();
  setupLargeImagePreview();
  setupAddons();
  const sidebar = document.getElementById('sidebar');
  if (sidebar) sidebar.style.display = '';
  // setup portal detail display update
  window.addHook('portalAdded', sidebarOnPortalAdded);
  window.addHook('portalDetailLoaded', sidebarOnPortalDetailLoaded);
};

/**
 * Renders player details into the website. Since the player info is
 * included as inline script in the original site, the data is static
 * and cannot be updated.
 *
 * @function setupPlayerStat
 */
window.setupPlayerStat = function () {
  // stock site updated to supply the actual player level, AP requirements and XM capacity values
  const level = window.PLAYER.verified_level;
  window.PLAYER.level = level; // for historical reasons IITC expects PLAYER.level to contain the current player level

  const n = window.PLAYER.nickname;
  window.PLAYER.nickMatcher = new RegExp('\\b(' + n + ')\\b', 'ig');

  const ap = parseInt(window.PLAYER.ap);
  const thisLvlAp = parseInt(window.PLAYER.min_ap_for_current_level);
  const nextLvlAp = parseInt(window.PLAYER.min_ap_for_next_level);

  let lvlUpAp: string | undefined;
  let lvlApProg: number | undefined;
  if (nextLvlAp) {
    lvlUpAp = window.digits(nextLvlAp - ap);
    lvlApProg = Math.round(((ap - thisLvlAp) / (nextLvlAp - thisLvlAp)) * 100);
  } // else zero nextLvlAp - so at maximum level(?)

  const xmMax = parseInt(window.PLAYER.xm_capacity);
  const xmRatio = Math.round((window.PLAYER.energy / xmMax) * 100);

  const cls = window.PLAYER.team === 'RESISTANCE' ? 'res' : 'enl';

  const t =
    `Level:\t${level}\n` +
    `XM:\t${window.PLAYER.energy} / ${xmMax}\n` +
    `AP:\t${window.digits(ap)}\n` +
    (nextLvlAp > 0 ? `level up in:\t${lvlUpAp} AP` : 'Maximum level reached(!)') +
    `\nInvites:\t${window.PLAYER.available_invites}` +
    `\n\nNote: your player stats can only be updated by a full reload (F5)`;

  const playerstat = document.getElementById('playerstat');
  if (!playerstat) return;
  playerstat.innerHTML = `<h2 data-popover="${t}">
      ${level}
      <div id="name">
        <span class="playername ${cls}">${window.PLAYER.nickname}</span>
        <a href="https://intel.ingress.com/logout" id="signout">sign out</a>
      </div>
      <div id="stats">
        <sup>XM: ${xmRatio}%</sup>
        <sub>${nextLvlAp > 0 ? 'level: ' + lvlApProg + '%' : 'max level'}</sub>
      </div>
    </h2>`;
};

/**
 * Adds the sidebar toggle to the map controls; a smartphone shows the sidebar as a pane instead
 */
function setupSidebarToggle() {
  document.body.classList.add('sidebar-open');
  if (IITC.utils.isSmartphone()) return;

  const SidebarToggle = L.Control.extend({
    options: { position: 'topright' },
    onAdd: () => {
      const container = L.DomUtil.create('div', 'iitc-sidebar-toggle');
      // a button: plugins call jQuery click() on it, which skips the listener of a link
      const button = L.DomUtil.create('button', '', container);
      button.id = 'sidebartoggle';
      button.type = 'button';
      button.accessKey = 'i';
      button.dataset.popover = 'Toggle sidebar [i]';
      button.setAttribute('aria-label', 'Toggle sidebar');
      const icon = L.DomUtil.create('iitc-icon', '', button);
      const showState = (open: boolean) => {
        icon.textContent = open ? 'chevron_right' : 'chevron_left';
        icon.setAttribute('fallback', open ? '▶' : '◀');
        button.setAttribute('aria-expanded', String(open));
      };
      showState(true);

      L.DomEvent.on(button, 'click', () => {
        const sidebar = document.getElementById('scrollwrapper')!;
        const open = !IITC.utils._isVisible(sidebar);
        sidebar.style.display = open ? '' : 'none';
        if (open) IITC.portal.display.resetScroll();
        document.body.classList.toggle('sidebar-open', open);
        showState(open);
        IITC.popover.close();
      });
      L.DomEvent.disableClickPropagation(container);
      return container;
    },
  });
  new SidebarToggle().addTo(window.map);
}

/**
 * Sets up event listeners for the large portal image view.
 * On the desktop the photo opens in a dialog;
 * on a smartphone the full size image is already rendered at the end of the sidebar,
 * so the click scrolls down to it instead.
 *
 * @function setupLargeImagePreview
 */
function setupLargeImagePreview() {
  const portaldetails = document.getElementById('portaldetails');
  if (!portaldetails) return;
  // delegated, as the preview is rendered anew with each portal
  portaldetails.addEventListener('click', function (event) {
    const target = event.target as Element;
    const preview = target.closest('.imgpreview');
    if (!preview || preview === portaldetails || !portaldetails.contains(preview)) return;

    if (IITC.utils.isSmartphone()) {
      if (preview !== target) return; // do not fire on #level

      IITC.popover.close();

      const fullImage = document.querySelector<HTMLElement>('#sidebar > .fullimg');
      if (!fullImage) return;

      fullImage.parentElement!.scrollTo({ top: fullImage.offsetTop, behavior: 'smooth' });
      return;
    }

    const img = preview.querySelector('img')!;
    // dialogs have 12px padding around the content
    const dlgWidth = Math.max(img.naturalWidth + 24, 500);
    // This might be a case where multiple dialogs make sense, for example
    // someone might want to compare images of multiple portals.  But
    // usually we only want to show one version of each image.
    // To support that, we'd need a unique key per portal.  Example, guid.
    // So that would have to be in the html fetched into details.

    const image = new Image(img.width, img.height);
    image.src = img.src;
    image.style = 'margin: auto; display: block';
    const title = document.querySelector<HTMLElement>('#portaltitle .value')?.innerText || '';
    window.dialog({
      html: image,
      title: title,
      id: 'iitc-portal-image',
      width: dlgWidth,
    });
  });
}

// fixed Addons ****************************************************************

/**
 * Updates the permalink href attribute on mouseover and click events.
 *
 * @function setPermaLink
 */
function setPermaLink(this: GlobalEventHandlers) {
  // the toolbox button, a link; as it always was: no position (the map view goes in), and `true` for options,
  // which takes no option
  (this as HTMLAnchorElement).href = IITC.portal.display.makePermalink(null as unknown as undefined, true as unknown as PermalinkOptions);
}

/**
 * Sets up additional elements in the sidebar, such as permalink and about dialog.
 *
 * @function setupAddons
 */
function setupAddons() {
  IITC.toolbox.addButton({
    id: 'permalink',
    label: 'Permalink',
    title: 'URL link to this map view',
    action: setPermaLink,
    mouseover: setPermaLink,
  });

  window.artifact.setup();

  window.RegionScoreboardSetup();
}

/**
 * portalAdded callback to update the sidebar
 *
 * @function sidebarOnPortalAdded
 */
function sidebarOnPortalAdded(data: { portal: PortalMarker }) {
  if (data.portal.options.guid === window.selectedPortal) {
    IITC.portal.display.renderDetails(window.selectedPortal);
  }
}

/**
 * portalDetailLoaded callback to update the sidebar
 *
 * @function sidebarOnPortalDetailLoaded
 */
function sidebarOnPortalDetailLoaded(data: PortalDetailLoadedData) {
  if (data.success && data.guid === window.selectedPortal) {
    IITC.portal.display.renderToSidebar(data.portal!);
  }
}
