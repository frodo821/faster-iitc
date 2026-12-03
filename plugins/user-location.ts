// @author         cradle
// @name           User Location
// @category       Tweaks
// @version        0.3.1
// @description    Show user location marker on map

/** Where the user is, and the direction they face, in degrees from north; null when not known. */
interface UserPosition {
  latlng: L.LatLng | null;
  direction: number | null;
}

/** The orientation events of the browsers: webkitCompassHeading is of Safari. */
type CompassEvent = Pick<DeviceOrientationEvent, 'type' | 'alpha' | 'absolute'> & { webkitCompassHeading?: number };

interface UserLocation {
  (): void;
  follow: boolean;
  user: UserPosition;
  browser: { watchId: number | null; isActive: boolean };
  locationLayer: L.LayerGroup;
  marker: L.Marker & { _icon?: HTMLElement };
  circle: L.Circle;
  icon: L.DivIcon;
  setup(): void;
  hasGeolocation: () => unknown;
  hasOrientation: () => unknown;
  initBrowserGeolocation(): Promise<void>;
  startBrowserGeolocation(): void;
  onBrowserLocationSuccess(position: GeolocationPosition): void;
  onBrowserLocationError(error: GeolocationPositionError): void;
  onBrowserOrientationChange(event: CompassEvent): void;
  onZoomEnd(): void;
  locate(lat: number, lng: number, accuracy: number, persistentZoom?: boolean): void;
  onLocationChange(lat: number, lng: number): void;
  onOrientationChange(direction: number | null): void;
  getUser(): UserPosition;
}

/** The app, which may follow the user as the map does. */
type FollowModeApp = { setFollowMode?(follow: boolean): void } | undefined;

/** What this plugin sets of Distance to portal: the location distances are from. */
interface DistanceToPortalLocation {
  currentLoc: L.LatLng | null;
}

// iOS asks before it gives the orientation
type OrientationEventStatics = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };

declare global {
  interface IITCPlugins {
    userLocation: UserLocation;
  }
}

const changelog = [
  { version: '0.3.1', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.3.0',
    changes: ['Add browser geolocation and compass support'],
  },
];

window.plugin.userLocation = function () {} as UserLocation;

window.plugin.userLocation.follow = false;
window.plugin.userLocation.user = { latlng: null, direction: null };

window.plugin.userLocation.browser = {
  watchId: null,
  isActive: false,
};

window.plugin.userLocation.setup = function () {
  // core declares the function without the name it takes
  (window.pluginCreateHook as (event: string) => void)('pluginUserLocation');

  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = '@include_string:user-location.css@';
  document.head.append(style);

  const cssClass = window.PLAYER.team === 'RESISTANCE' ? 'res' : 'enl';

  const latlng = new L.LatLng(0, 0);

  const icon = new L.DivIcon({
    iconSize: new L.Point(32, 32),
    iconAnchor: new L.Point(16, 16),
    className: 'user-location',
    html: `<div class="container ${cssClass} circle"><div class="outer"></div><div class="inner"></div></div>`,
  });

  const marker = new L.Marker(latlng, {
    icon: icon,
    zIndexOffset: 300,
    interactive: false,
  });

  const circle = new L.Circle(latlng, 40, {
    stroke: true,
    color: '#ffb900',
    opacity: 0.5,
    fillOpacity: 0.25,
    fillColor: '#ffb900',
    weight: 1.5,
    interactive: false,
  } as L.CircleOptions); // the radius is given apart

  window.plugin.userLocation.locationLayer = new L.LayerGroup();

  marker.addTo(window.plugin.userLocation.locationLayer);
  window.plugin.userLocation.locationLayer.addTo(window.map);
  window.addLayerGroup('User location', window.plugin.userLocation.locationLayer, true);

  Object.assign(window.plugin.userLocation, {
    user: { latlng, direction: null },
    marker,
    circle,
    icon,
  });

  window.map.on('zoomend', window.plugin.userLocation.onZoomEnd);
  window.plugin.userLocation.onZoomEnd();

  // Initialize browser geolocation if available
  window.plugin.userLocation.initBrowserGeolocation().then();

  // HOOK: fired when the marker is drawn the first time
  window.runHooks('pluginUserLocation', { event: 'setup', data: window.plugin.userLocation.user });
};

// Capability detection
window.plugin.userLocation.hasGeolocation = () => navigator?.geolocation?.watchPosition;
window.plugin.userLocation.hasOrientation = () => window.DeviceOrientationEvent;

// Browser geolocation initialization
window.plugin.userLocation.initBrowserGeolocation = async function () {
  if (window.isApp || !window.plugin.userLocation.hasGeolocation()) {
    return;
  }

  // Request orientation permission for iOS 13+ if needed
  if (window.plugin.userLocation.hasOrientation() && typeof (DeviceOrientationEvent as OrientationEventStatics).requestPermission === 'function') {
    try {
      await (DeviceOrientationEvent as OrientationEventStatics).requestPermission!();
    } catch {
      console.warn('IITC User Location: Orientation permission denied');
    }
  }

  // Reset orientation and start geolocation
  window.plugin.userLocation.onOrientationChange(null);
  window.plugin.userLocation.startBrowserGeolocation();
};

window.plugin.userLocation.startBrowserGeolocation = function () {
  if (window.plugin.userLocation.browser.isActive) return;

  const options = {
    enableHighAccuracy: true,
    timeout: 6000,
    maximumAge: 3000,
  };

  // Start position tracking
  window.plugin.userLocation.browser.watchId = navigator.geolocation.watchPosition(
    window.plugin.userLocation.onBrowserLocationSuccess,
    window.plugin.userLocation.onBrowserLocationError,
    options
  );

  // Start orientation tracking
  if (window.plugin.userLocation.hasOrientation()) {
    const eventType = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(eventType, window.plugin.userLocation.onBrowserOrientationChange as unknown as EventListener, true);
  }

  window.plugin.userLocation.browser.isActive = true;
};

// Geolocation callbacks
window.plugin.userLocation.onBrowserLocationSuccess = function (position) {
  const { latitude: lat, longitude: lng } = position.coords;
  window.plugin.userLocation.onLocationChange(lat, lng);
};

window.plugin.userLocation.onBrowserLocationError = function (error) {
  console.warn('IITC User Location: Browser geolocation error:', error);
};

window.plugin.userLocation.onBrowserOrientationChange = function (event) {
  const { type, alpha, webkitCompassHeading, absolute } = event;

  let heading: number | null = null;

  // Priority: deviceorientationabsolute → webkitCompassHeading → absolute fallback
  if (type === 'deviceorientationabsolute' && alpha !== null) {
    heading = 360 - alpha;
  } else if (webkitCompassHeading !== undefined) {
    heading = webkitCompassHeading;
  } else if (absolute === true && alpha !== null) {
    heading = 360 - alpha;
  }

  if (heading !== null) {
    // Simple normalization to 0-360 range
    heading = heading % 360;
    window.plugin.userLocation.onOrientationChange(heading);
  }
};

window.plugin.userLocation.onZoomEnd = function () {
  const { circle, locationLayer } = window.plugin.userLocation;
  // L.Path.CANVAS: of Leaflet 0.7, gone since
  const shouldShow = window.map.getZoom() >= 16 && !(L.Path as unknown as { CANVAS?: boolean }).CANVAS;

  if (shouldShow && !locationLayer.hasLayer(circle)) {
    locationLayer.addLayer(circle);
  } else if (!shouldShow && locationLayer.hasLayer(circle)) {
    locationLayer.removeLayer(circle);
  }
};

window.plugin.userLocation.locate = function (lat, lng, accuracy, persistentZoom) {
  if (window.plugin.userLocation.follow) {
    window.plugin.userLocation.follow = false;
    (window.app as FollowModeApp)?.setFollowMode?.(false);
    return;
  }

  const latlng = new L.LatLng(lat, lng);

  const latAccuracy = (180 * accuracy) / 40075017;
  const lngAccuracy = latAccuracy / Math.cos((Math.PI / 180) * lat);

  const bounds = new L.LatLngBounds([lat - latAccuracy, lng - lngAccuracy], [lat + latAccuracy, lng + lngAccuracy]);

  // an extremely close view is pretty pointless (especially with maps that support zoom level 20+)
  // so limit to 17 (enough to see all portals)
  const zoom = persistentZoom ? window.map.getZoom() : Math.min(window.map.getBoundsZoom(bounds), 17);

  if (window.map.getCenter().distanceTo(latlng) < 10) {
    window.plugin.userLocation.follow = true;
    (window.app as FollowModeApp)?.setFollowMode?.(true);
  }

  window.map.setView(latlng, zoom);
};

window.plugin.userLocation.onLocationChange = function (lat, lng) {
  if (!window.plugin.userLocation.marker) return;

  const latlng = new L.LatLng(lat, lng);
  const { user, marker, circle } = window.plugin.userLocation;

  user.latlng = latlng;
  marker.setLatLng(latlng);
  circle.setLatLng(latlng);

  // Update distance to portal plugin if available
  if (window.plugin.distanceToPortal) {
    (window.plugin.distanceToPortal as DistanceToPortalLocation).currentLoc = latlng;
    window.plugin.distanceToPortal.updateDistance();
  }

  // Follow mode logic
  if (window.plugin.userLocation.follow) {
    // move map if marker moves more than 35% from the center
    // 100% - 2*15% = 70% → 35% from center in either direction
    const bounds = window.map.getBounds().pad(-0.15);
    if (!bounds.contains(latlng)) {
      window.map.setView(latlng);
    }
  }

  // HOOK: fired when the marker location is changed
  window.runHooks('pluginUserLocation', { event: 'onLocationChange', data: user });
};

window.plugin.userLocation.onOrientationChange = function (direction) {
  const { marker, user } = window.plugin.userLocation;
  if (!marker) return;

  user.direction = direction;

  const icon = marker._icon;
  if (!icon) return;

  for (const container of icon.querySelectorAll<HTMLElement>('.container')) {
    if (direction === null) {
      container.classList.remove('arrow');
      container.classList.add('circle');
      container.style.setProperty('-webkit-transform', '');
      container.style.transform = '';
    } else {
      container.classList.remove('circle');
      container.classList.add('arrow');
      container.style.setProperty('-webkit-transform', `rotate(${direction}deg)`);
      container.style.transform = `rotate(${direction}deg)`;
    }
  }

  // HOOK: fired when the marker direction is changed
  window.runHooks('pluginUserLocation', { event: 'onOrientationChange', data: user });
};

window.plugin.userLocation.getUser = function () {
  return window.plugin.userLocation.user;
};

const setup = window.plugin.userLocation.setup;
