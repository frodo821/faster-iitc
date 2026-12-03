// @author         jonatkins
// @name           Missions
// @category       Info
// @version        0.4.0
// @description    View missions. Marking progress on waypoints/missions basis. Showing mission paths on the map.

import type { DialogBox } from '../core/code/dialog';
import type { PortalSummaryData } from '../core/code/entity_decode';
import type { PortalMarker } from '../core/code/portal_marker';
import type { SearchQuery, SearchResult } from '../core/code/search';

/** The location of a waypoint: a portal (its summary, and guid), or a field trip location with the waypoint title. */
type WaypointPortal = Partial<PortalSummaryData> & { latE6: number; lngE6: number; guid?: string; title?: string };

/** A waypoint of a mission, as decodeWaypoint gives it. */
interface Waypoint {
  hidden: boolean;
  guid: string;
  title: string;
  typeNum: number;
  type: string | null | undefined;
  objectiveNum: number;
  objective: string | null | undefined;
  portal?: WaypointPortal;
}

/** A mission with its waypoints, from getMissionDetails, as decodeMission gives it and the cache keeps it. */
interface Mission {
  guid: string;
  title: string;
  description: string;
  authorNickname: string;
  authorTeam: string;
  ratingE6: number;
  medianCompletionTimeMs: number;
  numUniqueCompletedPlayers: number;
  typeNum: number;
  type: string | null | undefined;
  waypoints: Waypoint[];
  image: string;
}

/** A mission in a list, from getTopMissionsInBounds or getTopMissionsForPortal. */
interface MissionSummary {
  guid: string;
  title: string;
  image: string;
  ratingE6: number;
  medianCompletionTimeMs: number;
}

/** An entry of the caches stored in localStorage. */
interface CacheEntry<T> {
  time: number;
  data: T;
}

/** The fields of progress, which localStorage keeps and sync syncs. */
type ProgressField = 'checkedMissions' | 'checkedWaypoints';
type StoredField =
  ProgressField | 'checkedMissionsUpdateQueue' | 'checkedMissionsUpdatingQueue' | 'checkedWaypointsUpdateQueue' | 'checkedWaypointsUpdatingQueue';

/** A result of the search for missions. */
type MissionSearchResult = SearchResult & { mission: Mission | MissionSummary };

/** What sync reports of a change. */
interface SyncEvent {
  isLocal: boolean;
  property: string;
}

/** jQuery UI tabs and sortable, which have no types here. */
type UiTabs = JQuery & {
  tabs(...args: unknown[]): UiTabs;
  sortable(...args: unknown[]): UiTabs;
};

interface Missions extends Record<StoredField, Record<string, boolean>> {
  missionCacheTime: number;
  portalMissionsCacheTime: number;
  MISSION_COLOR: string;
  MISSION_COLOR_ACTIVE: string;
  MISSION_COLOR_START: string;
  SYNC_DELAY: number;
  enableSync: boolean;
  missionTypeImages: string[];
  cacheByPortalGuid: Record<string, CacheEntry<MissionSummary[]>>;
  cacheByMissionGuid: Record<string, CacheEntry<Mission>>;
  markedStarterPortals: Record<string, L.CircleMarker>;
  markedMissionPortals: Record<string, unknown>;
  autoRefreshOnMoveEnd: boolean;
  isShowingPortalList?: boolean;
  isMissionListCollapsed?: boolean;
  fromPortalListToNormalListButton?: HTMLElement;
  syncTimer?: ReturnType<typeof setTimeout> | null;
  missionStartLayer: L.LayerGroup;
  missionLayer: L.LayerGroup;
  mobilePane: HTMLElement;
  tabs: HTMLElement;
  tabBar: HTMLElement;
  tabHeaders: Record<string, HTMLAnchorElement>;
  tabMarkers: Record<string, L.Path[]>;
  onPortalDetailsUpdated(data: { portalDetails: { mission?: boolean; mission50plus?: boolean } }): void;
  openTopMissions(bounds?: L.LatLngBounds): void;
  openPortalMissions(): void;
  openMission(guid: string): void;
  showMissionDialog(mission: Mission): void;
  showMissionListDialog(missions: (Mission | MissionSummary)[], caption: string, isPortalList?: boolean): void;
  onCollapseMissionList(): void;
  onExpandMissionList(): void;
  resizeMissionList(): void;
  /** called on the content of a dialog, and on the plugin */
  collapseFix(this: Node | Missions | undefined): void;
  zoomToMission(mission: Mission): void;
  getMissionBounds(mission: Mission): L.LatLngBounds;
  loadMissionsInBounds(bounds: L.LatLngBounds, callback: (missions: MissionSummary[], caption: string) => void, errorcallback?: (error: unknown) => void): void;
  loadPortalMissions(guid: string, callback: (missions: MissionSummary[]) => void, errorcallback?: (error: unknown) => void): void;
  loadMission(guid: string, callback: (mission: Mission) => void, errorcallback?: (error: unknown) => void): void;
  renderMissionList(missions: (Mission | MissionSummary)[]): HTMLElement;
  renderMissionSummary(mission: Mission | MissionSummary): HTMLElement;
  renderMissionDistance(mission: Mission, container: HTMLElement): void;
  renderMission(mission: Mission): HTMLElement;
  renderMissionWaypoint(waypoint: Waypoint, index: number, mission: Mission): HTMLElement;
  renderPortalCircle(portal: WaypointPortal): HTMLElement;
  toggleWaypoint(mid: string, mwpid: string, dontsave?: boolean): void;
  onWaypointChanged(data: { mwpid: string }): void;
  onWaypointsRefreshed(): void;
  toggleMission(mid: string): void;
  onMissionChanged(data: { mid: string }): void;
  onMissionsRefreshed(): void;
  getMissionCache(guid: string, updatePortals?: boolean): Mission | null;
  getPortalCache(guid: string): MissionSummary[] | null;
  storeCache(): void;
  storeLocal(key: StoredField): void;
  loadData(): void;
  loadLocal(key: StoredField): void;
  checkCacheSize(): void;
  cleanupPortalCache(): void;
  cleanupMissionCache(): void;
  drawMission(mission: Mission): L.Path[];
  removeMissionLayers(markers: L.Layer[]): void;
  highlightMissionLayers(markers: L.Layer[]): void;
  onPortalChanged(type: 'add' | 'update' | 'delete', guid: string, oldval: PortalMarker): void;
  syncQueue(): void;
  onIITCLoaded(): void;
  syncCallback(pluginName: string, fieldName: ProgressField, e: SyncEvent | null | undefined, fullUpdated: boolean): void;
  syncInitialed(pluginName: string, fieldName: ProgressField): void;
  onPaneChanged(pane: string): void;
  onMoveEnd(): void;
  onSearch(query: SearchQuery): void;
  addMissionsToQuery(query: SearchQuery, missions: (Mission | MissionSummary)[]): void;
  onSearchResultSelected(result: MissionSearchResult): boolean;
  setup(): void;
}

declare global {
  interface IITCPlugins {
    missions: Missions;
  }
}

const changelog = [
  {
    version: '0.4.0',
    changes: [
      'Register with the Sync plugin regardless of plugin load order',
      'Sort mission titles naturally, taking numbers into account',
      'Use a Material Symbols icon for the mobile pane',
      'Refactoring: use IITC.portal and IITC.utils APIs instead of legacy globals',
    ],
  },
  { version: '0.3.6', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.3.5',
    changes: ['Fix mission link missing from sidebar'],
  },
  {
    version: '0.3.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.3.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.3.2',
    changes: ['IITC.toolbox API is used to create plugin buttons'],
  },
  {
    version: '0.3.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

const MissionOrder = {
  Sequential: 1,
  NonSequential: 2,
  Hidden: 3,
};

const WaypointTarget = {
  Portal: 1,
  FieldTrip: 2,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a waypoint array, straight from the Intel server
const decodeWaypoint = function (data: any[]) {
  const result: Waypoint = {
    hidden: data[0],
    guid: data[1],
    title: data[2],
    typeNum: data[3],
    type: [null, 'Portal', 'Field Trip'][data[3]],
    objectiveNum: data[4],
    objective: [
      null,
      'Hack this Portal',
      'Capture or Upgrade Portal',
      'Create Link from Portal',
      'Create Field from Portal',
      'Install a Mod on this Portal',
      'Take a Photo',
      'View this Field Trip Waypoint',
      'Enter the Passphrase',
    ][data[4]],
  };

  if (data[5]) {
    switch (result.typeNum) {
      case WaypointTarget.Portal:
        result.portal = window.decodeArray.portal(data[5], 'summary');
        // Portal waypoints have the same guid as the respective portal.
        result.portal.guid = result.guid;
        break;
      case WaypointTarget.FieldTrip:
        // data[5] = [ "f", <latE6>, <lngE6> ]
        result.portal = {
          latE6: data[5][1],
          lngE6: data[5][2],
          title: result.title,
        };
        break;
    }
  }
  return result;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a mission array, straight from the Intel server
const decodeMission = function (data: any): Mission | undefined {
  if (typeof data !== 'object' || data.length === 0) return;

  return {
    guid: data[0],
    title: data[1],
    description: data[2],
    authorNickname: data[3],
    authorTeam: data[4],
    // Notice: this format is weird(100%: 1.000.000)
    ratingE6: data[5],
    medianCompletionTimeMs: data[6],
    numUniqueCompletedPlayers: data[7],
    typeNum: data[8],
    type: [null, 'Sequential', 'Non Sequential', 'Hidden'][data[8]],
    waypoints: data[9].map(decodeWaypoint),
    image: data[10],
  };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a mission summary array, straight from the Intel server
const decodeMissionSummary = function (data: any[]): MissionSummary {
  return {
    guid: data[0],
    title: data[1],
    image: data[2],
    ratingE6: data[3],
    medianCompletionTimeMs: data[4],
  };
};

const timeToRemaining = function (t: number) {
  let data = Math.trunc(t / 86400) + 'd ' + new Date((t % 86400) * 1000).toUTCString().replace(/.*(\d{2}):(\d{2}):(\d{2}).*/, '$1h $2m $3s');
  data = data.replace('0d', '');
  data = data.replace('00h', '');
  data = data.replace('00m', '');
  return data.trim();
};

// its methods see the whole plugin as this, with the fields that setup and loadData add
window.plugin.missions = {
  // 3 days.
  missionCacheTime: 3 * 24 * 3600 * 1e3,
  // 3 weeks.
  portalMissionsCacheTime: 21 * 24 * 3600 * 1e3,

  MISSION_COLOR: '#404000',
  MISSION_COLOR_ACTIVE: '#7f7f00',
  MISSION_COLOR_START: '#A6A600',

  SYNC_DELAY: 5000,
  enableSync: false,

  missionTypeImages: [
    '@include_img:images/mission-type-unknown.png@',
    '@include_img:images/mission-type-sequential.png@',
    '@include_img:images/mission-type-random.png@',
    '@include_img:images/mission-type-hidden.png@',
  ],

  onPortalDetailsUpdated: function (data) {
    if (!data.portalDetails.mission && !data.portalDetails.mission50plus) {
      return;
    }
    const openPortalMissions = this.openPortalMissions.bind(this);
    document.querySelectorAll('.linkdetails').forEach((linkdetails) => {
      const missionHtml = document.createElement('a');
      missionHtml.addEventListener('click', openPortalMissions);
      missionHtml.textContent = 'Missions';
      const aside = document.createElement('aside');
      aside.append(missionHtml);
      linkdetails.append(aside);
    });
  },

  openTopMissions: function (bounds) {
    bounds = bounds || window.map.getBounds();
    this.loadMissionsInBounds(bounds, this.showMissionListDialog.bind(this));
  },

  openPortalMissions: function () {
    const selectedPortalGuid = window.selectedPortal as string;

    this.loadPortalMissions(
      selectedPortalGuid,
      function (this: Missions, missions: MissionSummary[]) {
        if (!missions.length) {
          return;
        }

        if (missions.length === 1) {
          this.loadMission(missions[0].guid, this.showMissionDialog.bind(this));
        } else {
          const selectedPortal = window.portals[selectedPortalGuid];
          this.showMissionListDialog(missions, 'Missions at ' + selectedPortal.options.data.title, true);
        }
      }.bind(this)
    );
  },

  openMission: function (guid) {
    this.loadMission(guid, this.showMissionDialog.bind(this));
  },

  showMissionDialog: function (mission) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- as ever
    const me = this;
    const markers = this.drawMission(mission);
    const content = this.renderMission(mission);
    const id = mission.guid.replace(/\./g, '_'); // dots irritate the dialog framework and are not allowed in HTML IDs

    if (window.useAppPanes()) {
      if (this.tabHeaders[id]) {
        (this.tabHeaders[id].parentNode as HTMLElement).querySelector<HTMLElement>('.ui-icon-close')!.click();
      }

      this.tabMarkers[id] = markers;

      const button = content.insertBefore(document.createElement('button'), content.lastChild);
      button.textContent = 'Zoom to mission';
      button.addEventListener(
        'click',
        function () {
          me.zoomToMission(mission);
          window.show('map');
        },
        false
      );

      const li = this.tabBar.appendChild(document.createElement('li'));
      li.dataset['mission_id'] = id;

      const a = li.appendChild(document.createElement('a'));
      a.textContent = mission.title;
      a.href = '#mission_pane_' + id;
      this.tabHeaders[id] = a;
      const span = li.appendChild(document.createElement('span'));
      span.className = 'ui-icon ui-icon-close';
      span.textContent = 'Close mission';
      span.addEventListener(
        'click',
        function (this: Missions) {
          this.removeMissionLayers(markers);
          li.parentNode!.removeChild(li);
          content.parentNode!.removeChild(content);
          delete this.tabHeaders[id];
          delete this.tabMarkers[id];
          (($(this.tabs) as UiTabs).tabs('refresh').find('.ui-tabs-nav') as UiTabs).sortable('refresh');
        }.bind(this),
        false
      );

      this.tabs.appendChild(content);
      content.id = 'mission_pane_' + id;
      const tabs = $(this.tabs) as UiTabs;
      tabs.tabs('refresh');
      (tabs.find('.ui-tabs-nav') as UiTabs).sortable('refresh');
      tabs.tabs('option', 'active', -1);
      if (IITC.utils.isSmartphone()) {
        window.show('plugin-missions');
      }
    } else {
      window
        .dialog({
          id: 'plugin-mission-details-' + id,
          title: mission.title,
          height: 'auto',
          html: content,
          width: '450px',
          closeCallback: function () {
            me.removeMissionLayers(markers);
          },
          collapseCallback: this.collapseFix,
          expandCallback: this.collapseFix,
          focus: function () {
            me.highlightMissionLayers(markers);
          },
        })
        .dialog('option', 'buttons', {
          'Zoom to mission': function () {
            me.zoomToMission(mission);
          },
          OK: function (this: HTMLElement) {
            ($(this) as DialogBox).dialog('close');
          },
        });
    }
  },

  showMissionListDialog: function (missions, caption, isPortalList) {
    this.isShowingPortalList = isPortalList;

    // Check whether dialog is already open
    let openDialog = window.DIALOGS['dialog-missionsList'];
    if (openDialog) {
      // Dialog already there, expand if collapsed
      if (window.plugin.missions.isMissionListCollapsed) {
        const dia = openDialog.closest('.ui-dialog');
        dia?.querySelectorAll<HTMLElement>('.ui-dialog-titlebar-button-collapse').forEach((button) => button.click());
      }
    } else {
      // If dialog is not open, open it
      window.dialog({
        id: 'missionsList',
        html: this.renderMissionList(missions),
        height: 'auto',
        width: '400px',
        collapseCallback: this.onCollapseMissionList,
        expandCallback: this.onExpandMissionList,
        dragStop: this.resizeMissionList,
        title: caption,
        buttons: [
          {
            text: 'Create new mission',
            click: function () {
              open('https://missions.ingress.com/');
            },
          },
          {
            text: 'Ok',
            click: function (this: HTMLElement) {
              ($(this) as DialogBox).dialog('close');
            },
          },
          {
            text: 'Missions in view',
            css: { float: 'left', 'margin-right': '2px' },
            click: function () {
              window.plugin.missions.openTopMissions();
            },
            create: function (this: HTMLElement) {
              // Store a link to the button so that we can hide or show it.
              window.plugin.missions.fromPortalListToNormalListButton = this;
            },
          },
        ],
      });

      this.isMissionListCollapsed = false;
    }

    // Dialog will be open now
    openDialog = window.DIALOGS['dialog-missionsList'];

    // Set content and title
    openDialog.replaceChildren(this.renderMissionList(missions));
    ($(openDialog) as DialogBox).dialog({ title: caption });

    // When showing list for one portal, show button to switch back to general list, otherwise hide it
    const fromPortalListToNormalListButton = window.plugin.missions.fromPortalListToNormalListButton;
    if (fromPortalListToNormalListButton) fromPortalListToNormalListButton.style.display = isPortalList ? '' : 'none';

    this.resizeMissionList();
  },

  onCollapseMissionList: function () {
    window.plugin.missions.isMissionListCollapsed = true;
    window.plugin.missions.collapseFix();
  },

  onExpandMissionList: function () {
    window.plugin.missions.isMissionListCollapsed = false;
    window.plugin.missions.collapseFix();

    // When showing missions in View and not portal mission list, refresh list now
    if (!window.plugin.missions.isShowingPortalList) {
      window.plugin.missions.openTopMissions();
    }
  },

  resizeMissionList: function () {
    if (!window.plugin.missions.isMissionListCollapsed) {
      const openDialog = window.DIALOGS['dialog-missionsList'];

      if (openDialog) {
        // Make dialog choose height automatically based on content first
        // A few lines down we will restrict height to fit the screen
        ($(openDialog) as DialogBox).dialog({ height: 'auto' });

        // Restrict height of dialog to fit the screen
        // jQuery measures the dialog as jQuery UI places it
        const dialogHeight = $(openDialog).parent().height() as number;
        const dialogTop = $(openDialog).parent().offset()!.top;
        const mapHeight = window.map.getSize().y;

        if (dialogTop + dialogHeight > mapHeight) {
          let newHeight = mapHeight - dialogTop;
          newHeight = Math.max(newHeight, 100);

          ($(openDialog) as DialogBox).dialog({
            height: newHeight,
          });
        }
      }
    }
  },

  collapseFix: function () {
    if (this && (this as Node).parentNode) {
      ((this as Node).parentNode as HTMLElement).style.height = 'auto';
    }
  },

  zoomToMission: function (mission) {
    window.map.fitBounds(this.getMissionBounds(mission), { maxZoom: window.DEFAULT_ZOOM });
  },

  getMissionBounds: function (mission) {
    const latlngs = mission.waypoints
      .filter(function (waypoint) {
        return !!waypoint.portal;
      })
      .map(function (waypoint): L.LatLngTuple {
        return [waypoint.portal!.latE6 / 1e6, waypoint.portal!.lngE6 / 1e6];
      });

    return new L.LatLngBounds(latlngs);
  },

  loadMissionsInBounds: function (bounds, callback, errorcallback) {
    window.postAjax(
      'getTopMissionsInBounds',
      {
        northE6: (bounds.getNorth() * 1000000) | 0,
        southE6: (bounds.getSouth() * 1000000) | 0,
        westE6: (bounds.getWest() * 1000000) | 0,
        eastE6: (bounds.getEast() * 1000000) | 0,
      },
      function (data) {
        const missions: MissionSummary[] = data.result.map(decodeMissionSummary);
        if (!missions) {
          if (errorcallback) {
            errorcallback('Invalid data');
          }
          return;
        }
        callback(missions, 'Missions in View');
      },
      function (error) {
        // eslint-disable-next-line prefer-rest-params -- the arguments of the failed request, as ever
        console.error('Error loading missions in bounds', arguments);
        if (errorcallback) {
          errorcallback(error);
        }
      }
    );
  },

  loadPortalMissions: function (guid, callback, errorcallback) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- as ever
    const me = this;
    // Mission summary rarely goes stale.
    if (me.cacheByPortalGuid[guid] && this.cacheByPortalGuid[guid].time > Date.now() - this.portalMissionsCacheTime) {
      callback(me.cacheByPortalGuid[guid].data);
      return;
    }
    window.postAjax(
      'getTopMissionsForPortal',
      {
        guid: guid,
      },
      function (data) {
        const missions: MissionSummary[] = data.result.map(decodeMissionSummary);
        if (!missions) {
          if (errorcallback) {
            errorcallback('Invalid data');
          }
          return;
        }

        window.runHooks('plugin-missions-on-portal-loaded', { missions: missions, portalguid: guid });

        me.cacheByPortalGuid[guid] = {
          time: Date.now(),
          data: missions,
        };
        me.storeCache();
        callback(missions);
      },
      function (error) {
        // eslint-disable-next-line prefer-rest-params -- the arguments of the failed request, as ever
        console.error('Error loading portal missions', arguments);
        if (errorcallback) {
          errorcallback(error);
        }
        // awww
      }
    );
  },

  loadMission: function (guid, callback, errorcallback) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- as ever
    const me = this;
    // TODO: we need to refresh data often enough, portal data can quickly go stale
    if (this.cacheByMissionGuid[guid] && this.cacheByMissionGuid[guid].time > Date.now() - this.missionCacheTime) {
      callback(this.getMissionCache(guid, true) as Mission);
      return;
    }
    window.postAjax(
      'getMissionDetails',
      {
        guid: guid,
      },
      function (data) {
        const mission = decodeMission(data.result);
        if (!mission) {
          if (errorcallback) {
            errorcallback('Invalid data');
          }
          return;
        }

        window.runHooks('plugin-missions-loaded-mission', { mission: mission });

        me.cacheByMissionGuid[guid] = {
          time: Date.now(),
          data: mission,
        };
        me.storeCache();

        callback(mission);
      },
      function (error) {
        // eslint-disable-next-line prefer-rest-params -- the arguments of the failed request, as ever
        console.error('Error loading mission data: ' + guid + ', ' + Array.prototype.slice.call(arguments));

        if (errorcallback) {
          errorcallback(error);
        }
        // awww
      }
    );
  },

  renderMissionList: function (missions) {
    const container = document.createElement('div');

    // Natural Alphanumeric Sort
    const collator = new Intl.Collator(undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    missions.sort((a, b) => collator.compare(a.title, b.title));

    missions.forEach(function (this: Missions, mission) {
      container.appendChild(this.renderMissionSummary(mission));
    }, this);
    return container;
  },

  renderMissionSummary: function (mission) {
    const cachedMission = this.getMissionCache(mission.guid);

    const checked = this.checkedMissions[mission.guid];

    const container = document.createElement('div');
    container.className = 'plugin-mission-summary';
    container.dataset['mission_mid'] = mission.guid;
    if (checked) {
      container.classList.add('checked');
    }

    let img = container.appendChild(document.createElement('img'));
    img.src = mission.image;
    img.addEventListener(
      'click',
      function () {
        window.plugin.missions.toggleMission(mission.guid);
      },
      false
    );

    const title = container.appendChild(document.createElement('a'));
    title.textContent = mission.title;
    title.href = '/mission/' + mission.guid;
    title.addEventListener(
      'click',
      function (this: Missions, ev: MouseEvent) {
        this.openMission(mission.guid);
        // prevent browser from following link
        ev.preventDefault();
        return false;
      }.bind(this),
      false
    );

    if (cachedMission) {
      const span = container.appendChild(document.createElement('span'));
      span.className = 'nickname ' + (cachedMission.authorTeam === 'R' ? 'res' : 'enl');
      span.textContent = cachedMission.authorNickname;

      const distance = cachedMission.waypoints
        .filter(function (waypoint) {
          return !!waypoint.portal;
        })
        .map(function (waypoint) {
          return new L.LatLng(waypoint.portal!.latE6 / 1e6, waypoint.portal!.lngE6 / 1e6);
        })
        .map(function (latlng1, i, latlngs) {
          if (i === 0) return 0;
          const latlng2 = latlngs[i - 1];
          return latlng1.distanceTo(latlng2);
        })
        .reduce(function (a, b) {
          return a + b;
        }, 0);

      if (distance > 0) {
        let len;
        if (distance > 1000) {
          len = Math.round(distance / 100) / 10 + 'km';
        } else {
          len = Math.round(distance * 10) / 10 + 'm';
        }

        const infoLength = container.appendChild(document.createElement('span'));
        infoLength.className = 'plugin-mission-info length help';
        infoLength.dataset.popover = 'Length of this mission.\n\nNOTE: The actual distance required to cover may vary depending on several factors!';
        infoLength.textContent = len;
        img = infoLength.insertBefore(document.createElement('img'), infoLength.firstChild);
        img.src = '@include_img:images/mission-length.png@';
      }

      if (window.plugin.distanceToPortal && window.plugin.distanceToPortal.currentLoc) {
        const infoDistance = container.appendChild(document.createElement('span'));
        infoDistance.className = 'plugin-mission-info distance help';
        infoDistance.dataset.popover = 'Distance to this mission. Click to update.';
        infoDistance.addEventListener(
          'click',
          function () {
            window.plugin.missions.renderMissionDistance(cachedMission, infoDistance);
          },
          false
        );
        this.renderMissionDistance(cachedMission, infoDistance);
      }
    }

    container.appendChild(document.createElement('br'));

    const infoTime = container.appendChild(document.createElement('span'));
    infoTime.className = 'plugin-mission-info time help';
    infoTime.dataset.popover = 'Typical duration';
    infoTime.textContent = timeToRemaining((mission.medianCompletionTimeMs / 1000) | 0) + ' ';
    img = infoTime.insertBefore(document.createElement('img'), infoTime.firstChild);
    img.src = 'https://commondatastorage.googleapis.com/ingress.com/img/tm_icons/time.png';

    const infoRating = container.appendChild(document.createElement('span'));
    infoRating.className = 'plugin-mission-info rating help';
    infoRating.dataset.popover = 'Average rating';
    infoRating.textContent = ((mission.ratingE6 / 100) | 0) / 100 + '%' + ' ';
    img = infoRating.insertBefore(document.createElement('img'), infoRating.firstChild);
    img.src = 'https://commondatastorage.googleapis.com/ingress.com/img/tm_icons/like.png';

    if (cachedMission) {
      const infoPlayers = container.appendChild(document.createElement('span'));
      infoPlayers.className = 'plugin-mission-info players help';
      infoPlayers.dataset.popover = 'Unique players who have completed this mission';
      infoPlayers.textContent = cachedMission.numUniqueCompletedPlayers + ' ';
      img = infoPlayers.insertBefore(document.createElement('img'), infoPlayers.firstChild);
      img.src = 'https://commondatastorage.googleapis.com/ingress.com/img/tm_icons/players.png';

      const infoWaypoints = container.appendChild(document.createElement('span'));
      infoWaypoints.className = 'plugin-mission-info waypoints help';
      infoWaypoints.title =
        (cachedMission.type ? cachedMission.type + ' mission' : 'Unknown mission type') + ' with ' + cachedMission.waypoints.length + ' waypoints';
      infoWaypoints.textContent = cachedMission.waypoints.length + ' ';
      img = infoWaypoints.insertBefore(document.createElement('img'), infoWaypoints.firstChild);
      img.src = this.missionTypeImages[cachedMission.typeNum] || this.missionTypeImages[0];
    }

    return container;
  },

  renderMissionDistance: function (mission, container) {
    if (!(window.plugin.distanceToPortal && window.plugin.distanceToPortal.currentLoc)) return;

    const distances = mission.waypoints
      .filter(function (waypoint) {
        return !!waypoint.portal;
      })
      .map(function (waypoint) {
        const position = new L.LatLng(waypoint.portal!.latE6 / 1e6, waypoint.portal!.lngE6 / 1e6);
        const distance = position.distanceTo(window.plugin.distanceToPortal.currentLoc as L.LatLng);
        return {
          waypoint: waypoint,
          distance: distance,
          position: position,
        };
      });

    if (!distances.length) return;

    if (mission.typeNum === MissionOrder.NonSequential) {
      distances.sort(function (a, b) {
        return a.distance - b.distance;
      });
    }

    const position = distances[0].position;
    const distance = distances[0].distance;

    const bearing = window.plugin.distanceToPortal.currentLoc.bearingTo(position);

    container.textContent = window.plugin.distanceToPortal.formatDistance(distance);
    const bearingIndicator = document.createElement('span');
    bearingIndicator.className = 'portal-distance-bearing';
    // the prefixed properties jQuery also set are aliases of transform
    bearingIndicator.style.transform = 'rotate(' + bearing + 'deg)';
    container.prepend(bearingIndicator);
  },

  renderMission: function (mission) {
    const container = document.createElement('div');
    container.className = 'plugin-mission-details';

    const summary = container.appendChild(this.renderMissionSummary(mission));

    const desc = summary.appendChild(document.createElement('p'));
    desc.className = 'description';
    desc.textContent = mission.description;

    const list = container.appendChild(document.createElement('ol'));
    mission.waypoints.forEach(function (this: Missions, waypoint, index) {
      list.appendChild(this.renderMissionWaypoint(waypoint, index, mission));
    }, this);

    return container;
  },

  renderMissionWaypoint: function (waypoint, index, mission) {
    const container = document.createElement('li');
    container.className = 'plugin-mission-waypoint';
    let title: HTMLAnchorElement | HTMLSpanElement;

    if (waypoint.portal) {
      container.appendChild(this.renderPortalCircle(waypoint.portal));

      title = container.appendChild(document.createElement('a'));

      const lat = waypoint.portal.latE6 / 1e6;
      const lng = waypoint.portal.lngE6 / 1e6;
      const perma = IITC.portal.display.makePermalink([lat, lng]);

      (title as HTMLAnchorElement).href = perma;
      title.addEventListener(
        'click',
        function (ev) {
          if (IITC.utils.isSmartphone()) {
            window.show('map');
          }
          IITC.portal.selectByLatLng(lat, lng);
          ev.preventDefault();
          return false;
        },
        false
      );
      title.addEventListener(
        'dblclick',
        function (ev) {
          if (IITC.utils.isSmartphone()) {
            window.show('map');
          }
          IITC.portal.zoomToAndShow(waypoint.portal!.guid as string, [lat, lng]);
          ev.preventDefault();
          return false;
        },
        false
      );
    } else if (waypoint.typeNum === WaypointTarget.Portal) {
      // if portal is undefined, this waypoint is a deleted portal.
      title = container.appendChild(document.createElement('span'));
      container.classList.add('unavailable');
    } else {
      title = container.appendChild(document.createElement('span'));
    }

    title.className = 'title';
    if (waypoint.title) {
      title.textContent = waypoint.title;
    } else if (waypoint.portal && waypoint.portal.title) {
      title.textContent = waypoint.portal.title;
    } else {
      title.textContent = 'Unknown';
    }

    const mwpid = mission.guid + '-' + index + '-' + waypoint.guid;

    const label = container.appendChild(document.createElement('label'));

    const checkbox = label.appendChild(document.createElement('input'));
    checkbox.type = 'checkbox';
    checkbox.addEventListener(
      'change',
      function () {
        window.plugin.missions.toggleWaypoint(mission.guid, mwpid);
      },
      false
    );
    checkbox.dataset['mission_mwpid'] = mwpid;

    const objective = label.appendChild(document.createElement('span'));
    objective.textContent = waypoint.objective ? waypoint.objective : '?';

    return container;
  },

  renderPortalCircle: function (portal) {
    const team = window.TEAM_TO_CSS[window.getTeam(portal as { team: string })];
    const resCount = portal.resCount as number;
    const level = resCount === 0 ? 0 : portal.level; // we want neutral portals to be level 0

    const container = document.createElement('div');
    container.className = 'plugin-mission-portal-indicator help ' + team;
    container.textContent = level as unknown as string;
    container.dataset.popover = 'Level:\t' + level + '\nResonators:\t' + resCount + '\nHealth:\t' + portal.health + '%';

    for (let i = 0; i < resCount; i++) {
      const resonator = container.appendChild(document.createElement('div'));
      /* Firefox supports transform* without vendor prefix, but Android does not yet */
      resonator.style.webkitTransform = 'rotate(' + i * 45 + 'deg)';
      resonator.style.transform = 'rotate(' + i * 45 + 'deg)';
    }
    return container;
  },

  toggleWaypoint: function (mid, mwpid, dontsave) {
    if (this.checkedWaypoints[mwpid]) {
      delete this.checkedWaypoints[mwpid];
    } else {
      this.checkedWaypoints[mwpid] = true;
    }

    window.runHooks('plugin-missions-waypoint-changed', { mwpid: mwpid, local: true });
    if (!dontsave) {
      this.checkedWaypointsUpdateQueue[mwpid] = true;
      this.storeLocal('checkedWaypoints');
      this.storeLocal('checkedWaypointsUpdateQueue');
      this.syncQueue();
    }
  },

  onWaypointChanged: function (data) {
    const mwpid = data.mwpid;

    const checked = !!this.checkedWaypoints[mwpid];

    document.querySelectorAll<HTMLInputElement>('[data-mission_mwpid="' + mwpid + '"]').forEach((element) => (element.checked = checked));
  },

  onWaypointsRefreshed: function () {
    const checkedWaypoints = this.checkedWaypoints;
    document.querySelectorAll<HTMLInputElement>('[data-mission_mwpid]').forEach(function (element) {
      const mwpid = element.dataset['mission_mwpid'] as string;
      const checked = !!checkedWaypoints[mwpid];
      element.checked = checked;
    });
  },

  toggleMission: function (mid) {
    if (this.checkedMissions[mid]) {
      delete this.checkedMissions[mid];
    } else {
      this.checkedMissions[mid] = true;
    }

    window.runHooks('plugin-missions-mission-changed', { mid: mid, local: true });
    this.checkedMissionsUpdateQueue[mid] = true;
    this.storeLocal('checkedMissions');
    this.storeLocal('checkedMissionsUpdateQueue');
    this.syncQueue();
  },

  onMissionChanged: function (data) {
    const mid = data.mid;

    const checked = !!this.checkedMissions[mid];

    document.querySelectorAll('[data-mission_mid="' + mid + '"]').forEach((element) => element.classList.toggle('checked', checked));
  },

  onMissionsRefreshed: function () {
    const checkedMissions = this.checkedMissions;
    document.querySelectorAll<HTMLElement>('[data-mission_mid]').forEach(function (element) {
      const mid = element.dataset['mission_mid'] as string;
      const checked = !!checkedMissions[mid];
      element.classList.toggle('checked', checked);
    });
  },

  getMissionCache: function (guid, updatePortals) {
    if (this.cacheByMissionGuid[guid]) {
      const cache = this.cacheByMissionGuid[guid];
      // Update portal data from map if older then 2 minutes.
      if (updatePortals && cache.time < Date.now() - 2 * 60 * 1000) {
        cache.data.waypoints.map(function (waypoint) {
          if (!waypoint.portal) {
            return;
          }
          const wp = window.portals[waypoint.portal.guid as string];
          if (!wp) {
            return;
          }
          // as $.extend did: the values the map has, not those it lacks
          const data = wp.options.data as unknown as Record<string, unknown>;
          for (const key in data) {
            if (data[key] !== undefined) (waypoint.portal as Record<string, unknown>)[key] = data[key];
          }
        });
      }
      return cache.data;
    }
    return null;
  },

  getPortalCache: function (guid) {
    if (this.cacheByPortalGuid[guid]) {
      return this.cacheByPortalGuid[guid].data;
    }
    return null;
  },

  storeCache: function () {
    this.checkCacheSize();
    localStorage['plugins-missions-portalcache'] = JSON.stringify(this.cacheByPortalGuid);
    localStorage['plugins-missions-missioncache'] = JSON.stringify(this.cacheByMissionGuid);
  },

  storeLocal: function (key) {
    localStorage['plugins-missions-' + key] = JSON.stringify(this[key]);
  },

  loadData: function () {
    this.cacheByPortalGuid = JSON.parse(localStorage['plugins-missions-portalcache'] || '{}');
    this.cacheByMissionGuid = JSON.parse(localStorage['plugins-missions-missioncache'] || '{}');

    if ('plugins-missions-settings' in localStorage) {
      const settings = JSON.parse(localStorage['plugins-missions-settings'] || '{}');
      localStorage['plugins-missions-checkedMissions'] = JSON.stringify(settings.checkedMissions);
      localStorage['plugins-missions-checkedWaypoints'] = JSON.stringify(settings.checkedWaypoints);
      delete localStorage['plugins-missions-settings'];
    }

    this.loadLocal('checkedMissions');
    this.loadLocal('checkedMissionsUpdateQueue');
    this.loadLocal('checkedMissionsUpdatingQueue');
    this.loadLocal('checkedWaypoints');
    this.loadLocal('checkedWaypointsUpdateQueue');
    this.loadLocal('checkedWaypointsUpdatingQueue');

    this.autoRefreshOnMoveEnd = true;
  },

  loadLocal: function (key) {
    this[key] = JSON.parse(localStorage['plugins-missions-' + key] || '{}');
  },

  checkCacheSize: function () {
    if (JSON.stringify(this.cacheByPortalGuid).length > 1e6) {
      // 1 MB not MiB ;)
      this.cleanupPortalCache();
    }
    if (JSON.stringify(this.cacheByMissionGuid).length > 2e6) {
      // 2 MB not MiB ;)
      this.cleanupMissionCache();
    }
  },

  // Cleanup oldest half of the data.
  cleanupPortalCache: function () {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- as ever
    const me = this;
    const cache = Object.keys(this.cacheByPortalGuid);
    cache.sort(function (a, b) {
      return me.cacheByPortalGuid[a].time - me.cacheByPortalGuid[b].time;
    });
    const toDelete = (cache.length / 2) | 0;
    cache.splice(0, toDelete + 1).forEach(function (el) {
      delete me.cacheByPortalGuid[el];
    });
  },

  // Cleanup oldest half of the data.
  cleanupMissionCache: function () {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- as ever
    const me = this;
    const cache = Object.keys(this.cacheByMissionGuid);
    cache.sort(function (a, b) {
      return me.cacheByMissionGuid[a].time - me.cacheByMissionGuid[b].time;
    });
    const toDelete = (cache.length / 2) | 0;
    cache.splice(0, toDelete + 1).forEach(function (el) {
      delete me.cacheByMissionGuid[el];
    });
  },

  drawMission: function (mission) {
    const markers: L.Path[] = [];
    const latlngs: L.LatLngTuple[] = [];

    mission.waypoints.forEach(function (this: Missions, waypoint) {
      if (!waypoint.portal) {
        return;
      }

      const radius = window.portals[waypoint.portal.guid as string] ? (window.portals[waypoint.portal.guid as string].options.radius as number) * 1.75 : 5;
      const ll: L.LatLngTuple = [waypoint.portal.latE6 / 1e6, waypoint.portal.lngE6 / 1e6];
      latlngs.push(ll);

      const marker = L.circleMarker(ll, {
        radius: radius,
        weight: 3,
        opacity: 1,
        color: this.MISSION_COLOR,
        fill: false,
        dashArray: null as unknown as undefined,
        interactive: false,
      });
      this.missionLayer.addLayer(marker);
      markers.push(marker);
    }, this);

    const line = (L as unknown as { geodesicPolyline(latlngs: L.LatLngExpression[], options: L.PolylineOptions): L.Polyline }).geodesicPolyline(latlngs, {
      color: this.MISSION_COLOR,
      opacity: 1,
      weight: 2,
      interactive: false,
      dashArray: mission.typeNum === MissionOrder.NonSequential ? '1,5' : undefined,
    });
    this.missionLayer.addLayer(line);
    markers.push(line);
    return markers;
  },

  removeMissionLayers: function (markers) {
    markers.forEach(function (this: Missions, marker) {
      this.missionLayer.removeLayer(marker);
    }, this);
  },

  highlightMissionLayers: function (markers) {
    // layer.bringToFront() will break if the layer is not visible
    const bringToFront = window.map.hasLayer(window.plugin.missions.missionLayer);

    this.missionLayer.eachLayer(function (this: Missions, layer) {
      const active = markers.indexOf(layer) !== -1;
      (layer as L.Path).setStyle({
        color: active ? this.MISSION_COLOR_ACTIVE : this.MISSION_COLOR,
      });
      if (active && bringToFront) (layer as L.Path).bringToFront();
    }, this);
  },

  onPortalChanged: function (type, guid, oldval) {
    let portal;
    if (type === 'add' || type === 'update') {
      // Compatibility
      portal = window.portals[guid] || oldval;
      if (!portal.options.data.mission && !portal.options.data.mission50plus) {
        return;
      }
      if (this.markedStarterPortals[guid]) {
        return;
      }

      this.markedStarterPortals[guid] = L.circleMarker(new L.LatLng(portal.options.data.latE6 / 1e6, portal.options.data.lngE6 / 1e6), {
        radius: (portal.options.radius as number) + Math.ceil((portal.options.radius as number) / 2),
        weight: 3,
        opacity: 1,
        color: this.MISSION_COLOR_START,
        fill: false,
        dashArray: null as unknown as undefined,
        interactive: false,
      });
      this.missionStartLayer.addLayer(this.markedStarterPortals[guid]);
    } else if (type === 'delete') {
      if (!this.markedStarterPortals[guid]) {
        return;
      }

      this.missionStartLayer.removeLayer(this.markedStarterPortals[guid]);
      delete this.markedStarterPortals[guid];
    }
  },

  // sync the queue, but delay the actual sync to group a few updates in a single request
  syncQueue: function () {
    if (!this.enableSync) return;

    clearTimeout(this.syncTimer as ReturnType<typeof setTimeout>);

    this.syncTimer = setTimeout(
      function (this: Missions) {
        this.syncTimer = null;

        Object.assign(this.checkedMissionsUpdatingQueue, this.checkedMissionsUpdateQueue);
        this.checkedMissionsUpdateQueue = {};
        this.storeLocal('checkedMissionsUpdatingQueue');
        this.storeLocal('checkedMissionsUpdateQueue');
        window.plugin.sync.updateMap('missions', 'checkedMissions', Object.keys(this.checkedMissionsUpdatingQueue));

        Object.assign(this.checkedWaypointsUpdatingQueue, this.checkedWaypointsUpdateQueue);
        this.checkedWaypointsUpdateQueue = {};
        this.storeLocal('checkedWaypointsUpdatingQueue');
        this.storeLocal('checkedWaypointsUpdateQueue');
        window.plugin.sync.updateMap('missions', 'checkedWaypoints', Object.keys(this.checkedWaypointsUpdatingQueue));
      }.bind(this),
      this.SYNC_DELAY
    );
  },

  // called after IITC and all plugin loaded
  onIITCLoaded: function () {
    const match = location.pathname.match(/\/mission\/([0-9a-z.]+)/);
    if (match && match[1]) {
      const mid = match[1];

      this.loadMission(
        mid,
        function (this: Missions, mission: Mission) {
          this.openMission(mid);
          this.zoomToMission(mission);
        }.bind(this)
      );
    }
  },

  // called after local or remote change uploaded
  syncCallback: function (pluginName, fieldName, e, fullUpdated) {
    this.storeLocal(fieldName);
    // All data is replaced if another client updates the data while this client was offline,
    // fire a complete refresh
    if (fullUpdated) {
      if (fieldName === 'checkedMissions') {
        window.runHooks('plugin-missions-missions-refreshed');
      } else if (fieldName === 'checkedWaypoints') {
        window.runHooks('plugin-missions-waypoints-refreshed');
      }
      return;
    }

    if (!e) return;
    if (e.isLocal) {
      // Update pushed successfully, remove it from updatingQueue
      delete this[(fieldName + 'UpdatingQueue') as StoredField][e.property];
    } else {
      // Remote update
      delete this[(fieldName + 'UpdateQueue') as StoredField][e.property];
      this.storeLocal((fieldName + 'UpdateQueue') as StoredField);

      if (fieldName === 'checkedMissions') {
        window.runHooks('plugin-missions-mission-changed', { mid: e.property, local: false });
      } else if (fieldName === 'checkedWaypoints') {
        window.runHooks('plugin-missions-waypoint-changed', { mwpid: e.property, local: false });
      }
    }
  },

  // syncing of the field is initialed, upload all queued update
  syncInitialed: function (pluginName, fieldName) {
    this.enableSync = true;
    if (Object.keys(this[(fieldName + 'UpdateQueue') as StoredField]).length > 0) {
      this.syncQueue();
    }
  },

  onPaneChanged: function (pane) {
    if (pane === 'plugin-missions') {
      document.body.appendChild(this.mobilePane);
    } else if (this.mobilePane.parentNode) {
      this.mobilePane.parentNode.removeChild(this.mobilePane);
    }
  },

  onMoveEnd: function () {
    // When autorefresh is enabled (currently always)
    // and not showing mission list of one portal
    // and window not collapsed
    if (this.autoRefreshOnMoveEnd && !this.isShowingPortalList && !this.isMissionListCollapsed) {
      // and if dialog is visible
      if (window.DIALOGS['dialog-missionsList']) {
        // then refresh the mission list
        this.openTopMissions();
      }
    }
  },

  onSearch: function (query) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- as ever
    const self = this;

    const bounds = window.map.getBounds();

    if (query.confirmed) {
      this.loadMissionsInBounds(bounds, function (missions) {
        self.addMissionsToQuery(query, missions);
      });
    }

    const cachedMissions = Object.keys(this.cacheByMissionGuid).map(function (guid) {
      return self.cacheByMissionGuid[guid].data;
    });

    const cachedMissionsInView = cachedMissions.filter(function (mission) {
      return (
        mission.waypoints &&
        mission.waypoints.some(function (waypoint) {
          if (!waypoint) return false;
          if (!waypoint.portal) return false;
          return bounds.contains([waypoint.portal.latE6 / 1e6, waypoint.portal.lngE6 / 1e6]);
        })
      );
    });

    self.addMissionsToQuery(query, cachedMissionsInView);
  },

  addMissionsToQuery: function (query, missions) {
    const term = query.term.toLowerCase();

    missions.forEach(function (this: Missions, mission) {
      if (
        mission.title.toLowerCase().indexOf(term) === -1 &&
        (!(mission as Mission).description || (mission as Mission).description.toLowerCase().indexOf(term) === -1)
      ) {
        return;
      }

      if (
        query.results.some(function (result) {
          return (result as MissionSearchResult).mission && (result as MissionSearchResult).mission.guid === mission.guid;
        })
      ) {
        // mission already in list (a cached mission may be found again via missions in bounds)
        return;
      }

      const result: MissionSearchResult = {
        title: window.escapeHtmlSpecialChars(mission.title),
        description: (mission as Mission).description
          ? 'Recently viewed mission: <small class="plugin-mission-search-result-desc">' +
            window.escapeHtmlSpecialChars((mission as Mission).description) +
            '</small>'
          : 'Mission in view',
        icon: 'https://commondatastorage.googleapis.com/ingress.com/img/tm_icons/tm_cyan.png',
        onSelected: this.onSearchResultSelected.bind(this) as unknown as SearchResult['onSelected'],
        mission: mission,
        layer: null, // prevent a preview, we'll handle this
      };

      // mission may be a cached mission or contain the full details
      if ((mission as Mission).waypoints) {
        result.bounds = this.getMissionBounds(mission as Mission);
      }
      if ((mission as Mission).typeNum) {
        result.icon = this.missionTypeImages[(mission as Mission).typeNum] || this.missionTypeImages[0];
      }

      query.addResult(result);
    }, this);
  },

  onSearchResultSelected: function (result) {
    if (result.bounds) {
      window.map.fitBounds(result.bounds, { maxZoom: window.DEFAULT_ZOOM });
    }

    this.openMission(result.mission.guid);
    return false;
  },

  setup: function () {
    this.cacheByPortalGuid = {};
    this.cacheByMissionGuid = {};

    this.markedStarterPortals = {};
    this.markedMissionPortals = {};

    this.loadData();

    const style = document.createElement('style');
    style.type = 'text/css';
    // set as HTML, as jQuery did
    style.innerHTML = '@include_string:missions.css@';
    document.head.append(style);
    IITC.toolbox.addButton({
      label: 'Missions in view',
      action: () => window.plugin.missions.openTopMissions(),
    });

    if (window.useAppPanes()) {
      this.mobilePane = document.createElement('div');
      this.mobilePane.className = 'plugin-mission-pane';

      const button = this.mobilePane.appendChild(document.createElement('button'));
      button.textContent = 'Missions in view';
      button.addEventListener(
        'click',
        function (this: Missions) {
          this.openTopMissions();
        }.bind(this),
        false
      );

      this.tabs = this.mobilePane.appendChild(document.createElement('div'));
      this.tabBar = this.tabs.appendChild(document.createElement('ul'));
      this.tabHeaders = {};
      this.tabMarkers = {};

      (
        ($(this.tabs) as UiTabs)
          .tabs({
            activate: function (this: Missions, event: Event, ui: { newTab?: JQuery }) {
              if (!ui.newTab) return;

              const header = $(ui.newTab)[0];
              const id = header.dataset['mission_id'] as string;
              this.highlightMissionLayers(this.tabMarkers[id]);
            }.bind(this),
          })
          .find('.ui-tabs-nav') as UiTabs
      ).sortable({
        axis: 'x',
        stop: function (this: Missions) {
          ($(this.tabs) as UiTabs).tabs('refresh');
        },
      });

      window.app.addPane('plugin-missions', 'Missions', 'route');
      window.addHook('paneChanged', this.onPaneChanged.bind(this));
    }

    // window.addPortalHighlighter('Mission start point', this.highlight.bind(this));
    window.addHook('portalDetailsUpdated', this.onPortalDetailsUpdated.bind(this));

    window.addHook('search', this.onSearch.bind(this));

    window.map.on('moveend', this.onMoveEnd, this);

    // eslint-disable-next-line @typescript-eslint/no-this-alias -- as ever
    const me = this;
    window.addHook('portalAdded', function (data) {
      me.onPortalChanged('add', data.portal.options.guid, data.portal);
    });
    window.addHook('portalRemoved', function (data) {
      me.onPortalChanged('delete', data.portal.options.guid, data.portal);
    });

    this.missionStartLayer = new L.LayerGroup();
    this.missionLayer = new L.LayerGroup();

    window.layerChooser.addOverlay(this.missionStartLayer, 'Mission start portals', { default: false });
    window.layerChooser.addOverlay(this.missionLayer, 'Mission portals');

    // HOOKS:
    // - plugin-missions-loaded-mission
    // - plugin-missions-on-portal-loaded
    // - plugin-missions-mission-changed
    // - plugin-missions-missions-refreshed
    // - plugin-missions-waypoint-changed
    // - plugin-missions-waypoints-refreshed

    window.addHook('plugin-missions-mission-changed', this.onMissionChanged.bind(this));
    window.addHook('plugin-missions-missions-refreshed', this.onMissionsRefreshed.bind(this));
    window.addHook('plugin-missions-waypoint-changed', this.onWaypointChanged.bind(this));
    window.addHook('plugin-missions-waypoints-refreshed', this.onWaypointsRefreshed.bind(this));

    const registerFieldsForSyncing = () => {
      // sync may not be loaded yet, and fires this hook once it is
      if (!window.plugin.sync) {
        window.addHook('pluginSyncReady', registerFieldsForSyncing);
        return;
      }
      window.plugin.sync.registerMapForSync('missions', 'checkedMissions', this.syncCallback.bind(this), this.syncInitialed.bind(this));
      window.plugin.sync.registerMapForSync('missions', 'checkedWaypoints', this.syncCallback.bind(this), this.syncInitialed.bind(this));
    };
    registerFieldsForSyncing();

    setTimeout(this.onIITCLoaded.bind(this));
  },
} satisfies ThisType<Missions> & Partial<Missions> as Partial<Missions> as Missions;

const setup = window.plugin.missions.setup.bind(window.plugin.missions) as (() => void) & { priority?: string };
setup.priority = 'low';
