// @author         breunigs
// @name           Player activity tracker
// @category       Layer
// @version        0.14.2
// @description    Draw trails for the path a user took onto the map based on status messages in COMMs. Keeps three hours of data by default. Does not request chat data on its own, even if that would be useful.

import type { ChatDataAvailableData, MarkupEntity, ParsedMessage, PortalMarkup } from '../core/code/comm';
import type { SearchQuery, SearchResult } from '../core/code/search';

/** A message about an agent, kept with the event it happened at. */
interface TrackerAction {
  guid: string;
  time: number;
  markup: MarkupEntity[];
}

/** Where an agent was at a time: the portals of the messages, and the first one's name and address. */
interface TrackerEvent {
  latlngs: [number, number][];
  time: number;
  name?: string;
  address?: string;
  /** The messages of the event; an event an extension of the plugin stored may have none. */
  actions?: TrackerAction[];
}

/** A line of a popup: a message, or an event, shown as its portal. */
type PopupRow = TrackerAction | TrackerEvent;

/** What a portal link is made from: an event, or a portal of a message. */
type PortalLinkData = Pick<TrackerEvent, 'latlngs' | 'name' | 'address' | 'actions'> & { team?: string };

/** A marker of the plugin: its popup and its agent are in its options. */
type TrackerMarker = L.Marker & { options: L.MarkerOptions & { desc?: HTMLElement; player?: string } };

/** What the plugin knows of an agent: the faction, the events oldest first, and the marker drawn last. */
interface PlayerData {
  team: string;
  events: TrackerEvent[];
  marker?: TrackerMarker;
}

/** A search result of an agent. */
type PlayerSearchResult = SearchResult & { nickname: string };

interface PlayerTracker {
  (): void;
  setup(): void;
  iconEnl: new () => L.Icon.Default;
  iconRes: new () => L.Icon.Default;
  pathRenderer: L.Renderer;
  mapMoving?: boolean;
  drawnTracesEnl: L.LayerGroup;
  drawnTracesRes: L.LayerGroup;
  playerPopup: L.Popup;
  popupPlayer?: string;
  registerOptions: () => void;
  applyHistoryLength: () => void;
  formatTime: (time: number, now: number) => string | null;
  timeElement: (time: number) => HTMLElement;
  writeTimes: (container: HTMLElement) => void;
  refreshTimes: () => void;
  withoutPopupPan: (change: (popup: L.Popup) => void) => void;
  redraw: () => void;
  PATH_FRAMES: string[];
  pathFrame: number;
  animationTimer?: ReturnType<typeof setTimeout>;
  animatePaths: () => void;
  stored: Record<string, PlayerData>;
  refreshPopup: () => void;
  onClickListener(event: { target: TrackerMarker }): void;
  /** @deprecated */
  closeIconTooltips(): void;
  zoomListener(): void;
  getLimit(): number;
  discardOldData(): void;
  eventHasLatLng(ev: TrackerEvent, lat: number, lng: number): boolean;
  processNewData(data: Pick<ChatDataAvailableData, 'result'>): void;
  addAction: (ev: TrackerEvent, action: TrackerAction) => void;
  getLatLngFromEvent(ev: TrackerEvent): L.LatLng;
  drawData(): void;
  getDrawnTracesByTeam(team: string): L.LayerGroup;
  portalLink: (data: PortalLinkData) => HTMLElement;
  actionElement: (markup: MarkupEntity[]) => HTMLElement;
  handleData(data: Pick<ChatDataAvailableData, 'result'>): void;
  findUser(nick: string): PlayerData | false;
  centerMapOnUser(nick: string): boolean;
  onNicknameClicked(info: { event: MouseEvent; nickname: string }): boolean;
  onSearchResultSelected(result: PlayerSearchResult, event: Event | { type: string; stopPropagation(): void }): boolean;
  onSearch(query: SearchQuery): void;
  setupUserSearch(): void;
}

declare global {
  interface Window {
    /** How long actions are kept, in milliseconds: set from the History length option. */
    PLAYER_TRACKER_MAX_TIME: number;
    PLAYER_TRACKER_MIN_ZOOM: number;
    PLAYER_TRACKER_MIN_OPACITY: number;
    PLAYER_TRACKER_LINE_COLOUR: string;
    /** The most events listed in a popup. */
    PLAYER_TRACKER_MAX_DISPLAY_EVENTS: number;
    /** In milliseconds, for each step of the animated path. */
    PLAYER_TRACKER_ANIMATE_STEP_TIME: number;
  }
  interface IITCPlugins {
    playerTracker: PlayerTracker;
  }
}

const changelog = [
  {
    version: '0.14.2',
    changes: ['Refactoring: use IITC.chat, IITC.portal and IITC.utils APIs instead of legacy globals'],
  },
  { version: '0.14.1', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.14.0',
    changes: ['Using `IITC.utils.formatAgo` instead of the plugin own function', 'Refactoring to make it easier to extend plugin functions'],
  },
  {
    version: '0.13.2',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.13.1',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.13.0',
    changes: ['Removed unused and obsolete code'],
  },
  {
    version: '0.12.3',
    changes: ['Update for new COMM messages'],
  },
  {
    version: '0.12.2',
    changes: ['🐛 - Exclude __MACHINA__ actions'],
  },
];

window.PLAYER_TRACKER_MAX_TIME = 3 * 60 * 60 * 1000; // in milliseconds
window.PLAYER_TRACKER_MIN_ZOOM = 9;
window.PLAYER_TRACKER_MIN_OPACITY = 0.3;
window.PLAYER_TRACKER_LINE_COLOUR = '#FF00FD';
window.PLAYER_TRACKER_MAX_DISPLAY_EVENTS = 10; // Maximum number of events in a popup
window.PLAYER_TRACKER_ANIMATE_STEP_TIME = 150; // in milliseconds, for each step of the animated path

// use own namespace for plugin
window.plugin.playerTracker = function () {} as PlayerTracker;

window.plugin.playerTracker.setup = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = '@include_string:player-tracker.css@';
  document.head.append(style);

  const iconEnlImage = '@include_img:images/marker-green.png@';
  const iconEnlRetImage = '@include_img:images/marker-green-2x.png@';
  const iconResImage = '@include_img:images/marker-blue.png@';
  const iconResRetImage = '@include_img:images/marker-blue-2x.png@';

  window.plugin.playerTracker.iconEnl = L.Icon.Default.extend({
    options: {
      iconUrl: iconEnlImage,
      iconRetinaUrl: iconEnlRetImage,
      tooltipAnchor: IITC.map.tooltipAnchors.pinTip as L.PointTuple,
    },
  });
  window.plugin.playerTracker.iconRes = L.Icon.Default.extend({
    options: {
      iconUrl: iconResImage,
      iconRetinaUrl: iconResRetImage,
      tooltipAnchor: IITC.map.tooltipAnchors.pinTip as L.PointTuple,
    },
  });

  // the animated path repaints only this canvas, not the shared one with all portals, links and fields;
  // the paths take no clicks, so the pane lets them through to the layers below
  const pathPane = window.map.createPane('plugin-player-tracker-paths');
  pathPane.style.pointerEvents = 'none';
  pathPane.style.zIndex = 400 as unknown as string;
  window.plugin.playerTracker.pathRenderer = window.map.options.preferCanvas
    ? L.canvas({ pane: pathPane as unknown as string })
    : L.svg({ pane: pathPane as unknown as string });
  window.map.on('movestart', () => (window.plugin.playerTracker.mapMoving = true));
  window.map.on('moveend', () => (window.plugin.playerTracker.mapMoving = false));

  window.plugin.playerTracker.drawnTracesEnl = new L.LayerGroup();
  window.plugin.playerTracker.drawnTracesRes = new L.LayerGroup();
  // to avoid any favouritism, we'll put the player's own faction layer first
  if (window.PLAYER.team === 'RESISTANCE') {
    window.layerChooser.addOverlay(window.plugin.playerTracker.drawnTracesRes, 'Player Tracker Resistance');
    window.layerChooser.addOverlay(window.plugin.playerTracker.drawnTracesEnl, 'Player Tracker Enlightened');
  } else {
    window.layerChooser.addOverlay(window.plugin.playerTracker.drawnTracesEnl, 'Player Tracker Enlightened');
    window.layerChooser.addOverlay(window.plugin.playerTracker.drawnTracesRes, 'Player Tracker Resistance');
  }
  window.plugin.playerTracker.playerPopup = new L.Popup({
    offset: L.point(1, -34),
    maxWidth: 400,
    className: 'plugin-player-tracker-leaflet-popup',
  });

  window.addHook('publicChatDataAvailable', window.plugin.playerTracker.handleData);

  window.map.on('zoomend', function () {
    window.plugin.playerTracker.zoomListener();
  });
  window.plugin.playerTracker.zoomListener();

  window.plugin.playerTracker.setupUserSearch();
  // last, as a change of the options redraws what is set up above
  window.plugin.playerTracker.registerOptions();
  window.plugin.playerTracker.applyHistoryLength();
  window.plugin.playerTracker.animatePaths();
  setInterval(window.plugin.playerTracker.refreshTimes, 60 * 1000);
};

window.plugin.playerTracker.registerOptions = () => {
  IITC.options.register('player-activity-tracker', {
    title: 'Player tracker',
    blocks: [
      {
        type: 'select',
        key: 'timeFormat',
        title: 'Time in labels and popups',
        description: 'Clock time has the date when it is not today',
        choices: [
          { value: 'relative', label: 'Time ago' },
          { value: 'absolute', label: 'Clock time' },
        ],
        default: 'relative',
        onChange: () => {
          window.plugin.playerTracker.redraw();
        },
      },
      {
        type: 'boolean',
        key: 'animatePath',
        title: 'Animated path',
        description: 'Dashes run along the path the way the agent went',
        default: false,
        onChange: () => {
          window.plugin.playerTracker.redraw();
          window.plugin.playerTracker.animatePaths();
        },
      },
      {
        type: 'select',
        key: 'historyHours',
        title: 'History length',
        description: 'Older actions are dropped. A longer history builds up while IITC stays open',
        choices: [
          { value: 0.5, label: '30 minutes' },
          { value: 1, label: '1 hour' },
          { value: 2, label: '2 hours' },
          { value: 3, label: '3 hours' },
          { value: 6, label: '6 hours' },
          { value: 12, label: '12 hours' },
          { value: 24, label: '1 day' },
          { value: 72, label: '3 days' },
          { value: 168, label: '1 week' },
        ],
        default: 3,
        onChange: () => {
          window.plugin.playerTracker.applyHistoryLength();
          window.plugin.playerTracker.discardOldData();
          window.plugin.playerTracker.redraw();
        },
      },
      { type: 'heading', title: 'Labels' },
      {
        type: 'boolean',
        key: 'alwaysShowLabels',
        title: 'Always show',
        description: 'Otherwise on hover. Touch screens show labels only when they are always shown',
        default: false,
        onChange: () => window.plugin.playerTracker.redraw(),
      },
      {
        type: 'boolean',
        key: 'labelTime',
        title: 'Time of the last action',
        default: true,
        onChange: () => window.plugin.playerTracker.redraw(),
      },
      { type: 'heading', title: 'Popup' },
      {
        type: 'boolean',
        key: 'detailedPopup',
        title: 'Detailed view',
        description: 'What the agent did at each portal',
        default: false,
        onChange: () => window.plugin.playerTracker.redraw(),
      },
    ],
  });
};

/**
 * Sets how long actions are kept from the History length option
 */
window.plugin.playerTracker.applyHistoryLength = () => {
  window.PLAYER_TRACKER_MAX_TIME = IITC.options.get('player-activity-tracker.historyHours') * 60 * 60 * 1000;
};

/**
 * Formats the time of an event in the chosen format
 *
 * @param {number} time - Time of the event in milliseconds
 * @param {number} now - Current time in milliseconds
 * @returns {string} Time ago, or the clock time with the date when it is not today
 */
window.plugin.playerTracker.formatTime = (time: number, now: number) => {
  if (IITC.options.get('player-activity-tracker.timeFormat') === 'relative') return `${IITC.utils.formatAgo(time, now)} ago`;
  return IITC.utils.formatTimestamp(time, { now });
};

/**
 * Creates an element showing the time of an event in a popup, written again by `writeTimes`, with the time to the
 * second on hover
 *
 * @param {number} time - Time of the event in milliseconds
 * @returns {HTMLElement} The element
 */
window.plugin.playerTracker.timeElement = (time: number) =>
  IITC.utils.createElement(
    'span',
    { dataset: { time, popover: IITC.utils.formatTimestamp(time, { precision: 'seconds' }) } },
    window.plugin.playerTracker.formatTime(time, Date.now())
  );

// writes the times in a popup again, so they are current and in the chosen format
window.plugin.playerTracker.writeTimes = (container: HTMLElement) => {
  const now = Date.now();
  for (const element of container.querySelectorAll<HTMLElement>('[data-time]'))
    element.textContent = window.plugin.playerTracker.formatTime(Number(element.dataset.time), now);
};

// writes the times in open labels and popups again, so they stay current
window.plugin.playerTracker.refreshTimes = () => {
  for (const group of [window.plugin.playerTracker.drawnTracesEnl, window.plugin.playerTracker.drawnTracesRes]) {
    group.eachLayer((layer: L.Layer) => {
      const tooltip = layer.getTooltip();
      if (tooltip?.isOpen()) tooltip.update();
    });
  }
  if (window.plugin.playerTracker.playerPopup.isOpen()) {
    window.plugin.playerTracker.writeTimes(window.plugin.playerTracker.playerPopup.getContent() as HTMLElement);
    // a layout for the new width of the times
    window.plugin.playerTracker.withoutPopupPan((popup) => popup.update());
  }
};

// runs a change to the open popup, which lays it out again, without panning back to it, as the map may have been
// moved away from it on purpose
window.plugin.playerTracker.withoutPopupPan = (change: (popup: L.Popup) => void) => {
  const popup = window.plugin.playerTracker.playerPopup;
  const { autoPan } = popup.options;
  popup.options.autoPan = false;
  change(popup);
  popup.options.autoPan = autoPan;
};

window.plugin.playerTracker.redraw = () => {
  if (window.map.getZoom() < window.PLAYER_TRACKER_MIN_ZOOM) return;
  window.plugin.playerTracker.drawnTracesEnl.clearLayers();
  window.plugin.playerTracker.drawnTracesRes.clearLayers();
  window.plugin.playerTracker.drawData();
  window.plugin.playerTracker.refreshPopup();
};

// a dash of 7 and a gap of 6 with flat ends look like the static 5,8 with round ones; each step moves the dashes
// one unit further along a path, a zero-length dash at the start stands for a path that begins in a gap
window.plugin.playerTracker.PATH_FRAMES = Array.from({ length: 13 }, (_, shift) => {
  if (shift === 0) return '7,6';
  if (shift <= 6) return `0,${shift},7,${6 - shift}`;
  return `${shift - 6},6,${13 - shift},0`;
});
window.plugin.playerTracker.pathFrame = 0;

/**
 * Moves the dashes of the paths one step along, and plans the next step while the animated path is on
 */
window.plugin.playerTracker.animatePaths = () => {
  const playerTracker = window.plugin.playerTracker;
  clearTimeout(playerTracker.animationTimer);
  if (!IITC.options.get('player-activity-tracker.animatePath')) return;
  playerTracker.animationTimer = setTimeout(playerTracker.animatePaths, window.PLAYER_TRACKER_ANIMATE_STEP_TIME);
  // the map redraws everything once it stops
  if (playerTracker.mapMoving) return;

  playerTracker.pathFrame = (playerTracker.pathFrame + 1) % playerTracker.PATH_FRAMES.length;
  const dashArray = playerTracker.PATH_FRAMES[playerTracker.pathFrame];
  for (const group of [playerTracker.drawnTracesEnl, playerTracker.drawnTracesRes]) {
    if (!window.map.hasLayer(group)) continue;
    group.eachLayer((layer) => {
      if (layer instanceof L.Polyline) layer.setStyle({ dashArray });
    });
  }
};

window.plugin.playerTracker.stored = {};

// after a redraw an open popup takes the content of the new marker of its player, or closes when the player is gone
window.plugin.playerTracker.refreshPopup = () => {
  const playerTracker = window.plugin.playerTracker;
  if (!playerTracker.playerPopup.isOpen()) return;
  const marker = playerTracker.stored[playerTracker.popupPlayer as string]?.marker;
  if (!marker) {
    window.map.closePopup(playerTracker.playerPopup);
    return;
  }
  playerTracker.writeTimes(marker.options.desc as HTMLElement);
  playerTracker.withoutPopupPan((popup) => popup.setContent(marker.options.desc as HTMLElement));
};

window.plugin.playerTracker.onClickListener = function (event: { target: TrackerMarker }) {
  const marker = event.target;

  if (marker.options.desc) {
    window.plugin.playerTracker.popupPlayer = marker.options.player;
    window.plugin.playerTracker.writeTimes(marker.options.desc);
    window.plugin.playerTracker.playerPopup.setContent(marker.options.desc);
    window.plugin.playerTracker.playerPopup.setLatLng(marker.getLatLng());
    window.map.openPopup(window.plugin.playerTracker.playerPopup);
  }
};

/**
 * Does nothing: the tooltip of a marker closes by itself when the marker is cleared
 *
 * @deprecated
 */
window.plugin.playerTracker.closeIconTooltips = function () {};

window.plugin.playerTracker.zoomListener = function () {
  const ctrl = new Set<HTMLElement>();
  for (const span of document.querySelectorAll('.leaflet-control-layers-selector + span')) {
    if (span.textContent.includes('Player Tracker') && span.parentElement) ctrl.add(span.parentElement);
  }
  if (window.map.getZoom() < window.PLAYER_TRACKER_MIN_ZOOM) {
    window.plugin.playerTracker.drawnTracesEnl.clearLayers();
    window.plugin.playerTracker.drawnTracesRes.clearLayers();
    ctrl.forEach((label) => {
      label.classList.add('disabled');
      label.setAttribute('data-popover', 'Zoom in to show those.');
    });
    // note: zoomListener is also called at init time to set up things, so we only need to do this in here
    IITC.chat.backgroundChannelData('plugin.playerTracker', 'all', false); // disable this plugin's interest in 'all' COMM
  } else {
    ctrl.forEach((label) => {
      label.classList.remove('disabled');
      label.removeAttribute('data-popover');
    });
    // note: zoomListener is also called at init time to set up things, so we only need to do this in here
    IITC.chat.backgroundChannelData('plugin.playerTracker', 'all', true); // enable this plugin's interest in 'all' COMM
  }
};

window.plugin.playerTracker.getLimit = function () {
  return Date.now() - window.PLAYER_TRACKER_MAX_TIME;
};

window.plugin.playerTracker.discardOldData = function () {
  const limit = window.plugin.playerTracker.getLimit();
  for (const plrname in window.plugin.playerTracker.stored) {
    const player = window.plugin.playerTracker.stored[plrname];
    let i;
    const ev = player.events;
    for (i = 0; i < ev.length; i++) {
      if (ev[i].time >= limit) break;
    }
    if (i === 0) continue;
    if (i === ev.length) {
      delete window.plugin.playerTracker.stored[plrname];
      continue;
    }
    window.plugin.playerTracker.stored[plrname].events.splice(0, i);
  }
};

window.plugin.playerTracker.eventHasLatLng = function (ev: TrackerEvent, lat: number, lng: number) {
  let hasLatLng = false;
  for (const ll of ev.latlngs) {
    if (ll[0] === lat && ll[1] === lng) {
      hasLatLng = true;
      break;
    }
  }
  return hasLatLng;
};

window.plugin.playerTracker.processNewData = function (data: Pick<ChatDataAvailableData, 'result'>) {
  const limit = window.plugin.playerTracker.getLimit();
  for (const json of data.result) {
    // skip old data
    if (json[1] < limit) continue;

    // find player and portal information
    let plrname: string | undefined, plrteam: string | undefined, lat: number | undefined, lng: number | undefined, name, address;
    let skipThisMessage = false;
    markups: for (const markup of json[2].plext.markup) {
      switch (markup[0]) {
        case 'TEXT':
          // Destroy link and field messages depend on where the link or
          // field was originally created. Therefore it’s not clear which
          // portal the player is at, so ignore it.
          if (
            markup[1].plain.indexOf('destroyed the Link') !== -1 ||
            markup[1].plain.indexOf('destroyed a Control Field') !== -1 ||
            // COMM messages changed a bit, keep old rules ↑ in case of rollback
            markup[1].plain.indexOf('destroyed the') !== -1 ||
            markup[1].plain.indexOf('Your Link') !== -1
          ) {
            skipThisMessage = true;
            break markups;
          }
          break;
        case 'PLAYER':
          plrname = markup[1].plain;
          plrteam = markup[1].team;
          break;
        case 'PORTAL':
          // link messages are “player linked X to Y” and the player is at
          // X.
          lat = lat ? lat : (markup[1] as PortalMarkup).latE6 / 1e6;
          lng = lng ? lng : (markup[1] as PortalMarkup).lngE6 / 1e6;

          name = name ? name : markup[1].name;
          address = address ? address : markup[1].address;
          break;
      }
    }

    // skip unusable events
    if (!plrname || !lat || !lng || skipThisMessage || ![window.TEAM_RES, window.TEAM_ENL].includes(window.teamStringToId(plrteam))) {
      continue;
    }

    const action = { guid: json[0], time: json[1], markup: json[2].plext.markup };
    const newEvent: TrackerEvent = {
      latlngs: [[lat, lng]],
      time: json[1],
      name: name,
      address: address,
      actions: [action],
    };

    const playerData = window.plugin.playerTracker.stored[plrname];

    // short-path if this is a new player
    if (!playerData || playerData.events.length === 0) {
      window.plugin.playerTracker.stored[plrname] = {
        team: plrteam as string,
        events: [newEvent],
      };
      continue;
    }

    const evts = playerData.events;
    // a message seen before (COMM loaded again) changes nothing
    if (evts.some((ev) => ev.actions?.some((known) => known.guid === action.guid))) continue;

    // there’s some data already. Need to find correct place to insert: between the event before and the one after
    let i;
    for (i = 0; i < evts.length; i++) {
      if (evts[i].time > json[1]) break;
    }
    const prev: TrackerEvent | undefined = evts[i - 1];
    const next: TrackerEvent | undefined = evts[i];

    // so we have an event that happened at the same time. Most likely
    // this is multiple resos destroyed at the same time.
    if (prev && prev.time === json[1]) {
      prev.latlngs.push([lat, lng]);
      window.plugin.playerTracker.addAction(prev, action);
      continue;
    }

    // the time changed. Is the player still at the same location?

    // an older event at the location of the next one: the player was there already, and the event keeps its time
    if (next && window.plugin.playerTracker.eventHasLatLng(next, lat, lng)) {
      window.plugin.playerTracker.addAction(next, action);
      continue;
    }

    // a newer event at the location of the one before: the player is still there, and the event takes the newer time.
    // Otherwise it is a new event.
    if (prev && window.plugin.playerTracker.eventHasLatLng(prev, lat, lng)) {
      prev.time = json[1];
      window.plugin.playerTracker.addAction(prev, action);
    } else {
      evts.splice(i, 0, newEvent);
    }
  }
};

/**
 * Adds a message to the actions of an event unless it is there already, keeping them in time order
 *
 * @param {Object} ev - The event
 * @param {Object} action - The message, with its guid, time and markup
 */
window.plugin.playerTracker.addAction = (ev: TrackerEvent, action: TrackerAction) => {
  ev.actions ??= [];
  if (ev.actions.some((known) => known.guid === action.guid)) return;
  ev.actions.push(action);
  ev.actions.sort((a, b) => a.time - b.time);
};

window.plugin.playerTracker.getLatLngFromEvent = function (ev: TrackerEvent) {
  // TODO? add weight to certain events, or otherwise prefer them, to give better locations?
  let lats = 0;
  let lngs = 0;
  for (const latlng of ev.latlngs) {
    lats += latlng[0];
    lngs += latlng[1];
  }

  return new L.LatLng(lats / ev.latlngs.length, lngs / ev.latlngs.length);
};

window.plugin.playerTracker.drawData = function () {
  const isTouchDev = window.isTouchDevice();
  const showAlways = IITC.options.get('player-activity-tracker.alwaysShowLabels');
  const showTime = IITC.options.get('player-activity-tracker.labelTime');
  const detailed = IITC.options.get('player-activity-tracker.detailedPopup');

  const gllfe = window.plugin.playerTracker.getLatLngFromEvent;

  const polyLineByPlayerAndAge: Record<string, L.LatLng[][][]> = {};

  const split = window.PLAYER_TRACKER_MAX_TIME / 4;
  const now = Date.now();
  for (const plrname in window.plugin.playerTracker.stored) {
    const playerData = window.plugin.playerTracker.stored[plrname];
    if (!playerData || playerData.events.length === 0) {
      console.warn('broken player data for plrname=' + plrname);
      continue;
    }

    // gather line data and put them in buckets so we can color them by
    // their age
    for (let i = 1; i < playerData.events.length; i++) {
      const p = playerData.events[i];
      const ageBucket = Math.min(Math.trunc((now - p.time) / split), 4 - 1);
      // from the older event to the newer one, so the dashes of the animated path run the way the agent went
      const line = [gllfe(playerData.events[i - 1]), gllfe(p)];

      if (!polyLineByPlayerAndAge[plrname]) {
        polyLineByPlayerAndAge[plrname] = [[], [], [], []];
      }
      polyLineByPlayerAndAge[plrname][ageBucket].push(line);
    }

    const last = playerData.events.at(-1) as TrackerEvent;

    // label for marker - no HTML - written whenever it is shown, so the time in it stays current
    const tooltip = () => (showTime ? `${plrname}, ${window.plugin.playerTracker.formatTime(last.time, Date.now())}` : plrname);

    // popup for marker
    const el = IITC.utils.createElement;
    const team = playerData.team === 'RESISTANCE' ? 'res' : 'enl';
    const popup = el('div', { className: `plugin-player-tracker-popup plugin-player-tracker-popup-${team}` });
    popup.classList.toggle('plugin-player-tracker-popup-detailed', detailed);
    // keeps clear of the close button
    const header = el(
      'div',
      { className: 'plugin-player-tracker-popup-header' },
      el('span', { className: `nickname ${team}`, style: 'font-weight: bold' }, plrname)
    );
    popup.append(header);

    if (window.plugin.guessPlayerLevels?.fetchLevelDetailsByPlayer !== undefined) {
      const getLevel = (lvl: number) => el('span', { style: `padding: 4px; color: white; background-color: ${window.COLORS_LVL[lvl]}` }, String(lvl));
      const { min, guessed } = window.plugin.guessPlayerLevels.fetchLevelDetailsByPlayer(plrname);
      const level = el('span', { style: 'font-weight: bold; margin-left: 10px' }, 'Min level ', getLevel(min));
      if (min !== guessed) level.append(', guessed level: ', getLevel(guessed));
      header.append(level);
    }

    popup.append(
      el('div', {}, 'Last seen ', el('b', {}, window.plugin.playerTracker.timeElement(last.time))),
      el('div', { className: 'plugin-player-tracker-popup-line' }, 'at ', window.plugin.playerTracker.portalLink(last))
    );

    // the latest actions, or in the compact view the previous locations, the newest first; an event an extension
    // of the plugin stored without its messages shows as its portal
    const rows = (
      detailed
        ? playerData.events.flatMap<PopupRow>((ev) => (ev.actions?.length ? ev.actions : ev))
        : playerData.events.slice(-window.PLAYER_TRACKER_MAX_DISPLAY_EVENTS, -1)
    ).sort((a, b) => b.time - a.time);
    if (rows.length > 0) {
      const table = el('table', { className: 'plugin-player-tracker-events' });
      for (const row of rows.slice(0, window.PLAYER_TRACKER_MAX_DISPLAY_EVENTS)) {
        const what =
          'markup' in row
            ? window.plugin.playerTracker.actionElement(row.markup)
            : el('div', { className: 'plugin-player-tracker-popup-line' }, window.plugin.playerTracker.portalLink(row));
        table.append(el('tr', {}, el('td', { className: 'time' }, window.plugin.playerTracker.timeElement(row.time)), el('td', { className: 'entry' }, what)));
      }
      popup.append(table);
    }

    // marker opacity
    const relOpacity = 1 - (now - last.time) / window.PLAYER_TRACKER_MAX_TIME;
    const absOpacity = window.PLAYER_TRACKER_MIN_OPACITY + (1 - window.PLAYER_TRACKER_MIN_OPACITY) * relOpacity;

    // marker itself
    const icon = playerData.team === 'RESISTANCE' ? new window.plugin.playerTracker.iconRes() : new window.plugin.playerTracker.iconEnl();
    // as per OverlappingMarkerSpiderfier docs, click events (popups, etc) must be handled via it rather than the standard
    // marker click events. so store the popup text in the options, then display it in the oms click handler
    const markerPos = gllfe(last);
    const m: TrackerMarker = new L.Marker(markerPos, { icon: icon, opacity: absOpacity, desc: popup, player: plrname } as L.MarkerOptions);
    // a label on hover needs a mouse, an ever shown one fades with the marker and keeps to one side
    if (showAlways)
      m.bindTooltip(tooltip as () => string, { permanent: true, direction: 'right', opacity: absOpacity, className: 'plugin-player-tracker-label' });
    else if (!isTouchDev) m.bindTooltip(tooltip as () => string, { className: 'plugin-player-tracker-label' });
    m.addEventListener('spiderfiedclick', window.plugin.playerTracker.onClickListener);

    // m.bindPopup(title);

    playerData.marker = m;

    m.addTo(window.plugin.playerTracker.getDrawnTracesByTeam(playerData.team));
    window.registerMarkerForOMS(m);
  }

  // draw the poly lines to the map
  const animate = IITC.options.get('player-activity-tracker.animatePath');
  for (const [playerName, polyLineByAge] of Object.entries(polyLineByPlayerAndAge)) {
    polyLineByAge.forEach((polyLine, i) => {
      if (polyLine.length === 0) return;

      const opts: L.PolylineOptions = {
        weight: 2 - 0.25 * i,
        color: window.PLAYER_TRACKER_LINE_COLOUR,
        interactive: false,
        opacity: 1 - 0.2 * i,
        dashArray: animate ? window.plugin.playerTracker.PATH_FRAMES[window.plugin.playerTracker.pathFrame] : '5,8',
        lineCap: animate ? 'butt' : 'round',
        renderer: window.plugin.playerTracker.pathRenderer,
      };

      polyLine.forEach((poly) => {
        L.polyline(poly, opts).addTo(window.plugin.playerTracker.getDrawnTracesByTeam(window.plugin.playerTracker.stored[playerName].team));
      });
    });
  }
};

window.plugin.playerTracker.getDrawnTracesByTeam = function (team: string) {
  return team === 'RESISTANCE' ? window.plugin.playerTracker.drawnTracesRes : window.plugin.playerTracker.drawnTracesEnl;
};

/**
 * Creates a link that selects the portal of an event, and zooms to it on a double click; in the colour of the
 * faction that held the portal then, as the data or the newest message of the event names it
 *
 * @param {Object} data - The event, or anything with its latlngs, name, address and team
 * @returns {HTMLElement} The link
 */
window.plugin.playerTracker.portalLink = (data: PortalLinkData) => {
  const position = data.latlngs[0];
  const name = IITC.comm.getChatPortalName(data as unknown as PortalMarkup);
  // the portal the player was at comes first in a message
  const team = data.team ?? data.actions?.at(-1)?.markup.find(([type]) => type === 'PORTAL')?.[1].team;
  return IITC.utils.createElement(
    'a',
    {
      className: team ? window.TEAM_TO_CSS[IITC.utils.getTeamId(team)] : '',
      title: name,
      href: IITC.portal.display.makePermalink(position),
      onclick: (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        IITC.portal.selectByLatLng(position);
      },
      ondblclick: (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        window.map.setView(position, window.DEFAULT_ZOOM);
        IITC.portal.selectByLatLng(position);
      },
    },
    name
  );
};

/**
 * Writes a message as the chat shows it, on one line and without the player it is about, its portals in the
 * colour of their faction then
 *
 * @param {Array} markup - The markup of the message
 * @returns {HTMLElement} The line
 */
window.plugin.playerTracker.actionElement = (markup: MarkupEntity[]) => {
  const shown = IITC.comm.transformMessage({ markup } as ParsedMessage);
  if (shown[0]?.[0] === 'PLAYER') shown.shift();

  const el = IITC.utils.createElement;
  const line = el('div', { className: 'plugin-player-tracker-popup-line plugin-player-tracker-popup-action' });
  for (const [type, data] of shown) {
    if (type === 'PORTAL') {
      const portal = {
        latlngs: [[(data.latE6 as number) / 1e6, (data.lngE6 as number) / 1e6]] as [number, number][],
        name: data.name,
        address: data.address,
        team: data.team,
      };
      line.append(window.plugin.playerTracker.portalLink(portal));
    } else {
      // in a span, as the line would drop the spaces at the ends of a bare text
      line.append(el('span', {}, data.plain ?? ''));
    }
  }
  return line;
};

window.plugin.playerTracker.handleData = function (data: Pick<ChatDataAvailableData, 'result'>) {
  if (window.map.getZoom() < window.PLAYER_TRACKER_MIN_ZOOM) return;

  window.plugin.playerTracker.discardOldData();
  window.plugin.playerTracker.processNewData(data);

  window.plugin.playerTracker.drawnTracesEnl.clearLayers();
  window.plugin.playerTracker.drawnTracesRes.clearLayers();
  window.plugin.playerTracker.drawData();
  window.plugin.playerTracker.refreshPopup();
};

window.plugin.playerTracker.findUser = function (nick: string) {
  nick = nick.toLowerCase();
  let foundPlayerData: PlayerData | false = false;
  for (const plrname in window.plugin.playerTracker.stored) {
    if (plrname.toLowerCase() === nick) {
      foundPlayerData = window.plugin.playerTracker.stored[plrname];
      break;
    }
  }
  return foundPlayerData;
};

window.plugin.playerTracker.centerMapOnUser = function (nick: string) {
  const data = window.plugin.playerTracker.findUser(nick);
  if (!data) return false;

  const last = data.events[data.events.length - 1];
  const position = window.plugin.playerTracker.getLatLngFromEvent(last);

  if (IITC.utils.isSmartphone()) window.show('map');
  window.map.setView(position, window.map.getZoom());

  if (data.marker) {
    window.plugin.playerTracker.onClickListener({ target: data.marker });
  }
  return true;
};

window.plugin.playerTracker.onNicknameClicked = function (info: { event: MouseEvent; nickname: string }) {
  if (info.event.ctrlKey || info.event.metaKey) {
    return !window.plugin.playerTracker.centerMapOnUser(info.nickname);
  }
  return true; // don't interrupt hook
};

window.plugin.playerTracker.onSearchResultSelected = function (result: PlayerSearchResult, event: Event | { type: string; stopPropagation(): void }) {
  event.stopPropagation(); // prevent chat from handling the click

  if (IITC.utils.isSmartphone()) window.show('map');

  // if the user moved since the search was started, check if we have a new set of data
  if (false === window.plugin.playerTracker.centerMapOnUser(result.nickname)) window.map.setView(result.position as L.LatLng);

  if (event.type === 'dblclick') window.map.setZoom(window.DEFAULT_ZOOM);

  return true;
};

window.plugin.playerTracker.onSearch = function (query: SearchQuery) {
  let term = query.term.toLowerCase();

  if (term.length && term[0] === '@') term = term.slice(1);

  for (const nick in window.plugin.playerTracker.stored) {
    const data = window.plugin.playerTracker.stored[nick];
    if (nick.toLowerCase().indexOf(term) === -1) continue;

    const event = data.events[data.events.length - 1];

    query.addResult({
      title: `<mark class="nickname help ${window.TEAM_TO_CSS[window.getTeam(data)]}">${nick}</mark>`,
      nickname: nick,
      description: `${data.team.slice(0, 3)}, last seen ${IITC.utils.formatTimestamp(event.time)}`,
      position: window.plugin.playerTracker.getLatLngFromEvent(event),
      onSelected: window.plugin.playerTracker.onSearchResultSelected as SearchResult['onSelected'],
    } as PlayerSearchResult);
  }
};

window.plugin.playerTracker.setupUserSearch = function () {
  window.addHook('nicknameClicked', window.plugin.playerTracker.onNicknameClicked);
  window.addHook('search', window.plugin.playerTracker.onSearch);
};

const setup = window.plugin.playerTracker.setup;
