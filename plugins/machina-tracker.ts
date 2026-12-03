// @name           Machina tracker
// @author         McBen
// @category       Layer
// @version        1.1.3
// @description    Show locations of Machina activities

import type { ChatDataAvailableData, RawMessage } from '../core/code/comm';

/** The position of a portal entity of a message. */
type PortalLocation = { latE6: number; lngE6: number };

/** A portal of a link message. */
interface MachinaPortal {
  latLng: L.LatLng;
  name: string;
}

/** A portal Machina linked to, and when. */
interface MachinaLinkTarget extends MachinaPortal {
  time: number;
}

/** The links of Machina from a portal: the time of the oldest, the team in the messages, and where they go. */
interface MachinaEvent {
  time: number;
  team: string;
  from: MachinaPortal;
  to: MachinaLinkTarget[];
}

/** L.Point called with an array, as the plugin always has: Leaflet takes it as x, with no y. */
type PointFromArray = new (xy: [number, number]) => L.Point;

/** A marker of the plugin: its popup is in its options. */
type TrackerMarker = L.Marker & { options: L.MarkerOptions & { desc?: HTMLElement } };

interface MachinaTracker {
  (): void;
  MACHINA_TRACKER_MAX_TIME: number;
  MACHINA_TRACKER_MIN_ZOOM: number;
  events: MachinaEvent[];
  icon: L.Icon;
  popup: L.Popup;
  drawnTraces: L.LayerGroup;
  setup: () => void;
  registerOptions: () => void;
  applyHistoryLength: () => void;
  formatTime: (time: number, now: number) => string | null;
  timeElement: (time: number) => HTMLElement;
  writeTimes: (container: HTMLElement) => void;
  refreshTimes: () => void;
  redraw: () => void;
  onClickListener: (event: { target: TrackerMarker }) => void;
  zoomListener(): void;
  getLimit(): number;
  discardOldData(): void;
  toLanLng(locationData: { latE6: number; lngE6: number }): L.LatLng;
  createEvent(json: RawMessage): Partial<MachinaEvent> & { time: number };
  processNewData(data: Pick<ChatDataAvailableData, 'result'>): void;
  createPortalLink: (portal: MachinaPortal) => HTMLElement;
  drawData(): void;
  handleData(data: Pick<ChatDataAvailableData, 'result'>): void;
}

declare global {
  interface IITCPlugins {
    machinaTracker: MachinaTracker;
  }
}

const changelog = [
  {
    version: '1.1.3',
    changes: ['Refactoring: use IITC.portal and IITC.chat APIs instead of legacy globals'],
  },
  { version: '1.1.2', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '1.1.1',
    changes: ['Fix decayed messages attributed to Machina'],
  },
  {
    version: '1.1.0',
    changes: ['Using `IITC.utils.formatAgo` instead of the plugin own function'],
  },
  {
    version: '1.0.1',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '1.0.0',
    changes: ['First version'],
  },
];

// ensure plugin framework is there, even if iitc is not yet loaded
if (typeof window.plugin !== 'function') window.plugin = function () {} as unknown as IITCPlugins;

// PLUGIN START ////////////////////////////////////////////////////////
// use own namespace for plugin
window.plugin.machinaTracker = function () {} as MachinaTracker;
const machinaTracker = window.plugin.machinaTracker;

machinaTracker.MACHINA_TRACKER_MAX_TIME = 8 * 60 * 60 * 1000;
machinaTracker.MACHINA_TRACKER_MIN_ZOOM = 9;

machinaTracker.events = [];

machinaTracker.setup = () => {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = '@include_string:machina-tracker.css@';
  document.head.append(style);

  const iconImage = '@include_img:images/marker-machina.png@';

  machinaTracker.icon = new L.Icon({
    iconUrl: iconImage,
    iconSize: [26, 32],
    iconAnchor: [12, 32],
    tooltipAnchor: IITC.map.tooltipAnchors.pinTip as L.PointTuple,
  });

  machinaTracker.popup = new L.Popup({ offset: new (L.Point as unknown as PointFromArray)([1, -34]) });
  machinaTracker.drawnTraces = new L.LayerGroup([], { minZoom: machinaTracker.MACHINA_TRACKER_MIN_ZOOM } as L.LayerOptions);
  window.addLayerGroup('Machina Tracker', machinaTracker.drawnTraces, true);

  window.addHook('publicChatDataAvailable', machinaTracker.handleData);

  window.map.on('zoomend', machinaTracker.zoomListener);
  machinaTracker.zoomListener();
  // last, as a change of the options redraws what is set up above
  machinaTracker.registerOptions();
  machinaTracker.applyHistoryLength();
  setInterval(machinaTracker.refreshTimes, 60 * 1000);
};

machinaTracker.registerOptions = () => {
  IITC.options.register('machina-tracker', {
    title: 'Machina tracker',
    blocks: [
      {
        type: 'boolean',
        key: 'alwaysShowLabels',
        title: 'Always show time labels',
        description: 'Otherwise on hover. Touch screens show labels only when they are always shown',
        default: false,
        onChange: () => machinaTracker.redraw(),
      },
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
          machinaTracker.redraw();
          machinaTracker.refreshTimes();
        },
      },
      {
        type: 'select',
        key: 'historyHours',
        title: 'History length',
        description: 'Older actions are dropped. A longer history builds up while IITC stays open',
        choices: [
          { value: 1, label: '1 hour' },
          { value: 2, label: '2 hours' },
          { value: 4, label: '4 hours' },
          { value: 8, label: '8 hours' },
          { value: 12, label: '12 hours' },
          { value: 24, label: '1 day' },
          { value: 72, label: '3 days' },
          { value: 168, label: '1 week' },
        ],
        default: 8,
        onChange: () => {
          machinaTracker.applyHistoryLength();
          machinaTracker.discardOldData();
          machinaTracker.redraw();
        },
      },
    ],
  });
};

/**
 * Sets how long actions are kept from the History length option
 */
machinaTracker.applyHistoryLength = () => {
  machinaTracker.MACHINA_TRACKER_MAX_TIME = IITC.options.get('machina-tracker.historyHours') * 60 * 60 * 1000;
};

/**
 * Formats the time of an event in the chosen format
 *
 * @param {number} time - Time of the event in milliseconds
 * @param {number} now - Current time in milliseconds
 * @returns {string} Time ago, or the clock time with the date when it is not today
 */
machinaTracker.formatTime = (time: number, now: number) => {
  if (IITC.options.get('machina-tracker.timeFormat') === 'relative') return `${IITC.utils.formatAgo(time, now)} ago`;
  return IITC.utils.formatTimestamp(time, { now });
};

/**
 * Creates an element showing the time of an event in a popup, written again by `writeTimes`
 *
 * @param {number} time - Time of the event in milliseconds
 * @returns {HTMLElement} The element
 */
machinaTracker.timeElement = (time: number) => IITC.utils.createElement('span', { dataset: { time } }, machinaTracker.formatTime(time, Date.now()));

// writes the times in a popup again, so they are current and in the chosen format
machinaTracker.writeTimes = (container: HTMLElement) => {
  const now = Date.now();
  for (const element of container.querySelectorAll<HTMLElement>('[data-time]'))
    element.textContent = machinaTracker.formatTime(Number(element.dataset.time), now);
};

// writes the times in open labels and popups again, so they stay current
machinaTracker.refreshTimes = () => {
  machinaTracker.drawnTraces.eachLayer((layer: L.Layer) => {
    const tooltip = layer.getTooltip();
    if (tooltip?.isOpen()) tooltip.update();
  });
  if (machinaTracker.popup.isOpen()) {
    machinaTracker.writeTimes(machinaTracker.popup.getContent() as HTMLElement);
    // a layout for the new width of the times, without panning back to a popup the map was moved away from
    const { autoPan } = machinaTracker.popup.options;
    machinaTracker.popup.options.autoPan = false;
    machinaTracker.popup.update();
    machinaTracker.popup.options.autoPan = autoPan;
  }
};

machinaTracker.redraw = () => {
  if (window.map.getZoom() < machinaTracker.MACHINA_TRACKER_MIN_ZOOM) return;
  machinaTracker.drawnTraces.clearLayers();
  machinaTracker.drawData();
};

machinaTracker.onClickListener = (event: { target: TrackerMarker }) => {
  const marker = event.target;

  if (marker.options.desc) {
    machinaTracker.writeTimes(marker.options.desc);
    machinaTracker.popup.setContent(marker.options.desc);
    machinaTracker.popup.setLatLng(marker.getLatLng());
    window.map.openPopup(machinaTracker.popup);
  }
};

machinaTracker.zoomListener = function () {
  const ctrl = [...document.querySelectorAll('.leaflet-control-layers-list span')]
    .filter((span) => span.textContent.includes('Machina Tracker'))
    .map((span) => span.parentElement)
    .filter((label) => label?.matches('label')) as HTMLElement[];
  if (window.map.getZoom() < machinaTracker.MACHINA_TRACKER_MIN_ZOOM) {
    machinaTracker.drawnTraces.clearLayers();
    ctrl.forEach((label) => {
      label.classList.add('disabled');
      label.setAttribute('data-popover', 'Zoom in to show those.');
    });
    // note: zoomListener is also called at init time to set up things, so we only need to do this in here
    IITC.chat.backgroundChannelData('plugin.machinaTracker', 'all', false); // disable this plugin's interest in 'all' COMM
  } else {
    ctrl.forEach((label) => {
      label.classList.remove('disabled');
      label.removeAttribute('data-popover');
    });
    // note: zoomListener is also called at init time to set up things, so we only need to do this in here
    IITC.chat.backgroundChannelData('plugin.machinaTracker', 'all', true); // enable this plugin's interest in 'all' COMM
  }
};

machinaTracker.getLimit = function () {
  return new Date().getTime() - machinaTracker.MACHINA_TRACKER_MAX_TIME;
};

machinaTracker.discardOldData = function () {
  const limit = machinaTracker.getLimit();
  machinaTracker.events = machinaTracker.events.reduce((result: MachinaEvent[], event) => {
    event.to = event.to.filter((to) => to.time >= limit);
    if (event.to.length) {
      result.push(event);
    }
    return result;
  }, []);
};

machinaTracker.toLanLng = function (locationData: { latE6: number; lngE6: number }) {
  return new L.LatLng(locationData.latE6 / 1e6, locationData.lngE6 / 1e6);
};

machinaTracker.createEvent = function (json: RawMessage) {
  const newEvent: Partial<MachinaEvent> & { time: number } = { time: json[1] };
  json[2].plext.markup.forEach((markup) => {
    switch (markup[0]) {
      case 'PLAYER':
        newEvent.team = markup[1].team;
        break;
      case 'PORTAL':
        if (!newEvent.from) {
          newEvent.from = {
            latLng: machinaTracker.toLanLng(markup[1] as PortalLocation),
            name: markup[1].name as string,
          };
        } else {
          newEvent.to = [
            {
              latLng: machinaTracker.toLanLng(markup[1] as PortalLocation),
              name: markup[1].name as string,
              time: json[1],
            },
          ];
        }
        break;
    }
  });

  return newEvent;
};

machinaTracker.processNewData = function (data: Pick<ChatDataAvailableData, 'result'>) {
  const limit = machinaTracker.getLimit();
  data.result.forEach((json) => {
    if (json[1] >= limit) {
      const newEvent = machinaTracker.createEvent(json);
      if (newEvent.from && newEvent.to && newEvent.team && [window.TEAM_MAC, window.TEAM_NONE].includes(window.teamStringToId(newEvent.team))) {
        const prevEvent = machinaTracker.events.find((e) => e.from.latLng.equals((newEvent as MachinaEvent).from.latLng));
        if (!prevEvent) {
          machinaTracker.events.push(newEvent as MachinaEvent);
        } else {
          const newTo = newEvent.to[0];
          if (!prevEvent.to.some((to) => newTo.latLng.equals(to.latLng) && newTo.time === to.time)) {
            prevEvent.to.push(newTo);
            prevEvent.to.sort((a, b) => a.time - b.time);
            prevEvent.time = prevEvent.to[0].time;
          }
        }
      }
    }
  });
};

machinaTracker.createPortalLink = (portal: MachinaPortal) =>
  IITC.utils.createElement(
    'a',
    {
      className: 'text-overflow-ellipsis',
      title: portal.name,
      href: IITC.portal.display.makePermalink(portal.latLng),
      onclick: (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        IITC.portal.selectByLatLng(portal.latLng);
      },
      ondblclick: (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        window.map.setView(portal.latLng, window.DEFAULT_ZOOM);
        IITC.portal.selectByLatLng(portal.latLng);
      },
    },
    portal.name
  );

machinaTracker.drawData = function () {
  const isTouchDev = window.isTouchDevice();
  const showAlways = IITC.options.get('machina-tracker.alwaysShowLabels');

  const split = machinaTracker.MACHINA_TRACKER_MAX_TIME / 4;
  const now = new Date().getTime();

  machinaTracker.events.forEach((event) => {
    const ageBucket = Math.min((now - event.time) / split, 3);
    const position = event.from.latLng;

    // written whenever the label is shown, so the time in it stays current
    const title = () => machinaTracker.formatTime(event.time, Date.now());
    const icon = machinaTracker.icon;
    const opacity = 1 - 0.2 * ageBucket;

    const el = IITC.utils.createElement;
    const popup = el(
      'div',
      { className: 'plugin-machina-tracker-popup' },
      el('div', { className: 'plugin-machina-tracker-popup-header' }, machinaTracker.createPortalLink(event.from)),
      el(
        'ul',
        { className: 'plugin-machina-tracker-link-list' },
        ...event.to.map((to) => el('li', {}, machinaTracker.createPortalLink(to), ' ', machinaTracker.timeElement(to.time)))
      )
    );

    const m = new L.Marker(position, { icon, opacity, desc: popup } as L.MarkerOptions);
    // a label on hover needs a mouse, an ever shown one fades with the marker and keeps to one side
    if (showAlways) m.bindTooltip(title as () => string, { permanent: true, direction: 'right', opacity, className: 'plugin-machina-tracker-label' });
    else if (!isTouchDev) m.bindTooltip(title as () => string, { className: 'plugin-machina-tracker-label' });
    m.addEventListener('spiderfiedclick', machinaTracker.onClickListener);

    window.registerMarkerForOMS(m);
    m.addTo(machinaTracker.drawnTraces);
  });
};

machinaTracker.handleData = function (data: Pick<ChatDataAvailableData, 'result'>) {
  if (window.map.getZoom() < machinaTracker.MACHINA_TRACKER_MIN_ZOOM) return;

  machinaTracker.discardOldData();
  machinaTracker.processNewData(data);

  machinaTracker.drawnTraces.clearLayers();
  machinaTracker.drawData();
};

const setup = machinaTracker.setup;
