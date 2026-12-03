// @author         949
// @name           Find farms on map
// @category       Layer
// @version        1.5.0
// @description    Show farms by minimum level

import type { PortalMarker } from '../core/code/portal_marker';

/** google.maps.LatLng, of the Google Maps API, with the distance this plugin gives it. */
interface GoogleLatLng {
  lat(): number;
  lng(): number;
  distanceFrom(newLatLng: L.LatLng): number;
}

/** google.maps.Circle, of the Google Maps API. */
interface GoogleCircle {
  setCenter(center: GoogleLatLng): void;
  setRadius(radius: number): void;
  getBounds(): { contains(latlng: GoogleLatLng): boolean };
}

interface FarmFind {
  (): void;
  minLevel: number | string;
  minNearby: number;
  Radius: number;
  levelLayerGroup: L.LayerGroup;
  drawnItems: L.FeatureGroup;
  getNearbyPortalCount(portal: PortalMarker): number;
  checkPortals(): void;
  drawCircle(farm: PortalMarker[]): void;
  setupCSS(): void;
  changeLevel(): void;
}

declare global {
  interface Window {
    /** the Google Maps API of the Intel page, as much as the plugin uses */
    google: { maps: { Circle: new () => GoogleCircle; LatLng: new (lat: number, lng: number) => GoogleLatLng } };
  }
  interface IITCPlugins {
    farmFind: FarmFind;
  }
}

const changelog = [
  {
    version: '1.5.0',
    changes: ['Respect safe-area insets and the mobile top controls bar', 'Refactoring: use IITC.utils API instead of legacy globals'],
  },
  {
    version: '1.4.5',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '1.4.4',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '1.4.3',
    changes: ['IITC.toolbox API is used to create plugin buttons'],
  },
  {
    version: '1.4.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
  {
    version: '1.3.0',
    changes: ['Added mobile support'],
  },
  {
    version: '1.2.1',
    changes: ['Fixed dropdown location overlap'],
  },
  {
    version: '1.2.0',
    changes: ['Circle is sent to back on mouseover', 'Clicking on circle displays portal counts for farm (including portals of level lower than farm)'],
  },
  {
    version: '1.1.2',
    changes: ['Fixed the portal counts (shown in console)'],
  },
  {
    version: '1.1.1',
    changes: ['Changed circle stroke weight and opacity, making it easier to see when zoomed out.'],
  },
  {
    version: '1.1.0',
    changes: [
      'Changed radius function and center function -\n' +
        'Center is now the midpoint of the max and min long and lat coords\n' +
        'Radius is distance from center to furthest portal (i.e., now the circle will be limited to portals in the farm)',
    ],
  },
];

// use own namespace for plugin
window.plugin.farmFind = function () {} as FarmFind;
let possibleFarmPortals: PortalMarker[] = [];

window.plugin.farmFind.getNearbyPortalCount = function (portal) {
  const circle: GoogleCircle = new window.google.maps.Circle();
  const center: GoogleLatLng = new window.google.maps.LatLng(portal.getLatLng().lat, portal.getLatLng().lng);
  circle.setCenter(center);
  circle.setRadius(window.plugin.farmFind.Radius);

  let nearby8Portals = 0;

  for (const i in window.portals) {
    const otherPortal: PortalMarker = window.portals[i];
    const thisPortal: GoogleLatLng = new window.google.maps.LatLng(otherPortal.getLatLng().lat, otherPortal.getLatLng().lng);
    // the level chosen is a string, compared as a number
    if (circle.getBounds().contains(thisPortal) && otherPortal.options.level >= (window.plugin.farmFind.minLevel as number)) {
      nearby8Portals++;
    }
  }
  // console.log(nearby8Portals);
  return nearby8Portals;
};

window.plugin.farmFind.checkPortals = function () {
  possibleFarmPortals = [];
  window.plugin.farmFind.levelLayerGroup.clearLayers();
  // console.log(window.portals.length);
  for (const i in window.portals) {
    const portal: PortalMarker = window.portals[i];
    if (window.plugin.farmFind.getNearbyPortalCount(portal) > window.plugin.farmFind.minNearby) {
      // console.log("Farm identified");
      possibleFarmPortals.push(portal);
    }
  }
  console.log('Farm Portals: ' + possibleFarmPortals.length);
  const farms: PortalMarker[][] = [];
  // kept from one portal to the next, as the var it was
  let alreadyInAnotherFarm: boolean | undefined;
  for (let i = 0; i < possibleFarmPortals.length; i++) {
    // console.log("Checking portal " + i);
    const thisPortal = possibleFarmPortals[i];
    let alreadyInFarm = false;
    for (let x = 0; x < farms.length; x++) {
      // console.log(alreadyInFarm);
      // a portal as a key, '[object Object]': never in the list
      if ((thisPortal as unknown as string) in farms[x]) alreadyInFarm = true;
    }

    // console.log("Portal " + i + " already in farm: " + alreadyInFarm);

    if (!alreadyInFarm) {
      const portalsInFarm: PortalMarker[] = [];
      const circle: GoogleCircle = new window.google.maps.Circle();
      const center: GoogleLatLng = new window.google.maps.LatLng(thisPortal.getLatLng().lat, thisPortal.getLatLng().lng);
      circle.setCenter(center);
      circle.setRadius(window.plugin.farmFind.Radius);
      portalsInFarm.push(thisPortal);
      for (let p = 0; p < possibleFarmPortals.length; p++) {
        // console.log("Checking distance from portal " + p);
        const portalLoc: GoogleLatLng = new window.google.maps.LatLng(possibleFarmPortals[p].getLatLng().lat, possibleFarmPortals[p].getLatLng().lng);

        let farmIndex = 0;
        if (circle.getBounds().contains(portalLoc) && possibleFarmPortals[p] !== thisPortal) {
          alreadyInAnotherFarm = false;
          for (let x = 0; x < farms.length; x++) {
            // console.log(alreadyInFarm);
            for (let o = 0; o < farms[x].length; o++) {
              if (possibleFarmPortals[p] === farms[x][o]) {
                // console.log("Portal " + p + " in farm " + (x+1) + " at index " + o);
                alreadyInAnotherFarm = true;
                farmIndex = x;
              }
            }
          }
          // console.log("Already in another farm: " + alreadyInAnotherFarm);

          if (alreadyInAnotherFarm === false) {
            // console.log("Farm " + (farms.length + 1) + " adding portal " + p);
            portalsInFarm.push(possibleFarmPortals[p]);
          } else {
            // hmmm... portal is in range, but portal is in another farm, so let's extend this farm
            for (let prt = 0; prt < portalsInFarm.length; prt++) {
              farms[farmIndex].push(portalsInFarm[prt]);
            }

            // console.log("Farm " + (farmIndex + 1) + " now has " + farms[farmIndex].length + " portals");
            p = 6000;
          }
        }
      }

      if (!alreadyInAnotherFarm) {
        farms.push(portalsInFarm);
        // console.log("Farm " + (farms.length) + ": " + portalsInFarm.length + " portals");
      }
    }
  }

  // console.log(farms.length);
  for (let i = 0; i < farms.length; i++) {
    farms[i] = findUnique(farms[i]);
    console.log('Farm ' + (i + 1) + ': ' + farms[i].length + ' portals');
  }
  // console.log(farms);

  window.plugin.farmFind.drawnItems = new L.FeatureGroup();

  for (let farm = 0; farm < farms.length; farm++) {
    window.plugin.farmFind.drawCircle(farms[farm]);
  }
};

const findUnique = function (farm: PortalMarker[]) {
  const unique: PortalMarker[] = [];
  for (let p = 0; p < farm.length; p++) {
    // console.log(farm[p].options.guid);
    let found = false;
    for (let u = 0; u < unique.length; u++) {
      // console.log(unique[u].options.guid);
      if (farm[p].options.guid === unique[u].options.guid) found = true;
    }
    if (!found) unique.push(farm[p]);
  }

  return unique;
};

window.plugin.farmFind.drawCircle = function (farm) {
  const latArray: number[] = [];
  const lngArray: number[] = [];
  const countArray: number[] = [];
  // console.log("Find Center");
  for (let p = 0; p < farm.length; p++) {
    latArray.push(farm[p].getLatLng().lat);
    lngArray.push(farm[p].getLatLng().lng);
    const level = Math.floor(farm[p].options.level);
    if (countArray[level] === null) countArray[level] = 0;
    countArray[level]++;
  }

  console.log(countArray);
  let popupMsg = 'Portal Count<br>';
  for (let i = 1; i < 9; i++) {
    if (countArray[i] !== null) popupMsg += `Level ${i}: ${countArray[i]}<br>`;
  }

  const north = Math.max.apply(null, lngArray);
  const south = Math.min.apply(null, lngArray);
  const east = Math.max.apply(null, latArray);
  const west = Math.min.apply(null, latArray);

  const center: GoogleLatLng = new window.google.maps.LatLng((east + west) / 2, (north + south) / 2);
  // console.log(center);
  // console.log("Find Radius");
  let radius = 0;
  for (let p = 0; p < farm.length; p++) {
    const temp = center.distanceFrom(farm[p].getLatLng());
    if (temp > radius) radius = temp;
  }

  // console.log(radius);
  // ((20 - map._zoom) * 1000) / map._zoom

  const latlng = new L.LatLng(center.lat(), center.lng());
  // console.log("latlng: " + latlng);
  const optCircle = { color: 'red', opacity: 0.7, fill: true, fillColor: 'red', fillOpacity: 0.7, weight: 15, interactive: true };
  const circle = new L.Circle(latlng, radius, optCircle as L.CircleOptions);
  circle.bindPopup(popupMsg);

  circle.on('mouseover', function () {
    circle.bringToBack();
  });
  circle.on('click', function () {
    circle.bringToBack();
  });
  // console.log("circle: " + circle);
  circle.addTo(window.plugin.farmFind.levelLayerGroup);
};

window.google.maps.LatLng.prototype.distanceFrom = function (this: GoogleLatLng, newLatLng: L.LatLng) {
  // setup our variables
  const lat1 = this.lat();
  const radianLat1 = lat1 * (Math.PI / 180);

  const lng1 = this.lng();
  const radianLng1 = lng1 * (Math.PI / 180);

  const lat2 = newLatLng.lat;
  const radianLat2 = lat2 * (Math.PI / 180);

  const lng2 = newLatLng.lng;
  const radianLng2 = lng2 * (Math.PI / 180);

  // sort out the radius, MILES or KM?
  const earth_radius = 6378.1; // (km = 6378.1) OR (miles = 3959) - radius of the earth

  // sort our the differences
  const diffLat = radianLat1 - radianLat2;
  const diffLng = radianLng1 - radianLng2;
  // put on a wave (hey the earth is round after all)
  const sinLat = Math.sin(diffLat / 2);
  const sinLng = Math.sin(diffLng / 2);

  // maths - borrowed from http://www.opensourceconnections.com/wp-content/uploads/2009/02/clientsidehaversinecalculation.html
  const a = Math.pow(sinLat, 2.0) + Math.cos(radianLat1) * Math.cos(radianLat2) * Math.pow(sinLng, 2.0);

  // work out the distance
  const distance = earth_radius * 2 * Math.asin(Math.min(1, Math.sqrt(a)));

  // return the distance
  return distance * 1000;
};

window.plugin.farmFind.setupCSS = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent =
    '' +
    '#farm_level_select {' +
    ' position: absolute;' +
    ' top: calc(var(--safe-area-inset-top) + 5px);' +
    ' left: calc(var(--safe-area-inset-left) + 180px);' +
    ' z-index: 2500;' +
    ' font-size:11px;' +
    ' font-family: "coda",arial,helvetica,sans-serif;' +
    ' background-color:#0E3C46;' +
    ' color:#ffce00;' +
    '}\n' +
    'body.smartphone #farm_level_select {' +
    ' top: var(--safe-area-inset-top);' +
    ' right: var(--safe-area-inset-right);' +
    ' left: auto;' +
    ' margin-right: 0;' +
    '}\n' +
    'body.smartphone.show-controls #farm_level_select {' +
    ' top: calc(var(--safe-area-inset-top) + var(--top-controls-height) + 10px);' +
    ' right: calc(var(--safe-area-inset-right) + 60px);' +
    '}\n';
  document.head.append(style);
};

window.plugin.farmFind.changeLevel = function () {
  const myselect = document.getElementById('farm_level_select') as HTMLSelectElement;
  const level = myselect.options[myselect.selectedIndex].value;
  window.plugin.farmFind.minLevel = level;
  IITC.toolbox.updateButton('findFarmClick', {
    label: 'L' + window.plugin.farmFind.minLevel + ' Farms',
    title: 'Check portals in view for L' + window.plugin.farmFind.minLevel + ' farms',
    action: window.plugin.farmFind.checkPortals,
  });
};

const setup = function () {
  window.plugin.farmFind.minLevel = 7;
  window.plugin.farmFind.minNearby = 5;
  window.plugin.farmFind.setupCSS();
  window.plugin.farmFind.Radius = 500;
  IITC.toolbox.addButton({
    id: 'findFarmClick',
    label: 'L' + window.plugin.farmFind.minLevel + ' Farms',
    title: 'Check portals in view for L' + window.plugin.farmFind.minLevel + ' farms',
    action: window.plugin.farmFind.checkPortals,
  });
  window.plugin.farmFind.levelLayerGroup = new L.LayerGroup();
  document.body.insertAdjacentHTML(
    'beforeend',
    '<select onchange="window.plugin.farmFind.changeLevel()" id="farm_level_select"><option value=1>Farm level 1</option><option value=2>Farm level 2</option><option value=3>Farm level 3</option><option value=4>Farm level 4</option><option value=5>Farm level 5</option><option value=6>Farm level 6</option><option value=7>Farm level 7</option><option value=8>Farm level 8</option></select>'
  );
  const myselect = document.getElementById('farm_level_select') as HTMLSelectElement;
  myselect.options.selectedIndex = 6;
  window.layerChooser.addOverlay(window.plugin.farmFind.levelLayerGroup, 'Farms');
};
