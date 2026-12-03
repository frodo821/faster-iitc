// @author         Fly33
// @name           Fly Links
// @category       Draw
// @version        0.5.4
// @description    Calculate how to link the portals to create the largest tidy set of nested fields. Enable from the layer chooser.

import type { PortalMarker } from '../core/code/portal_marker';

/** A portal on the screen: its point on the map pane, with its position. */
type FlyPoint = L.Point & { latlng: L.LatLng };

interface FlyEdge {
  a: FlyPoint;
  b: FlyPoint;
  depth: number;
}

interface FlyTriangle {
  a: FlyPoint;
  b: FlyPoint;
  c: FlyPoint;
  depth: number;
}

interface FlyLinks {
  MAX_PORTALS_TO_LINK: number;
  linksLayerGroup: L.LayerGroup;
  fieldsLayerGroup: L.LayerGroup;
  updateLayer(): void;
  Edge: new (a: FlyPoint, b: FlyPoint, depth: number) => FlyEdge;
  Triangle: new (a: FlyPoint, b: FlyPoint, c: FlyPoint, depth: number) => FlyTriangle;
}

/** What the plugin uses of draw tools, when it is there. */
interface DrawTools {
  drawnItems: L.LayerGroup;
  getLocationFilters?(): ((portal: PortalMarker) => boolean)[];
  filterEvents?: L.Evented;
}

/** A portal marker as Leaflet has placed it on the map pane. */
type PlacedPortal = PortalMarker & { _point: L.Point; _latlng: L.LatLng };

/** L.Geodesic, loaded from core/external: not in the typings of Leaflet. */
interface GeodesicLeaflet {
  GeodesicPolyline: new (...args: never[]) => L.Polyline & { _rings?: L.Point[][] };
}

declare global {
  interface IITCPlugins {
    flyLinks: FlyLinks;
  }
}

const changelog = [
  { version: '0.5.4', changes: ['Refactoring: update Leaflet API usage'] },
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
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const flyLinks = {} as FlyLinks;
window.plugin.flyLinks = flyLinks;

// const values
flyLinks.MAX_PORTALS_TO_LINK = 100;

flyLinks.linksLayerGroup = null as unknown as L.LayerGroup;
flyLinks.fieldsLayerGroup = null as unknown as L.LayerGroup;

flyLinks.updateLayer = function () {
  if (!window.map.hasLayer(flyLinks.linksLayerGroup) && !window.map.hasLayer(flyLinks.fieldsLayerGroup)) {
    return;
  }

  flyLinks.linksLayerGroup.clearLayers();
  flyLinks.fieldsLayerGroup.clearLayers();

  const distance = function (a: L.Point, b: L.Point) {
    return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
  };

  const drawLink = function (a: FlyPoint, b: FlyPoint, style: L.PolylineOptions) {
    const poly = L.polyline([a.latlng, b.latlng], style);
    poly.addTo(flyLinks.linksLayerGroup);
  };

  const drawField = function (a: FlyPoint, b: FlyPoint, c: FlyPoint, style: L.PolylineOptions) {
    const poly = L.polygon([a.latlng, b.latlng, c.latlng], style);
    poly.addTo(flyLinks.fieldsLayerGroup);
  };

  const EPS = 1e-9;
  const det = function (a: L.Point, b: L.Point, c: L.Point) {
    return a.x * b.y - a.y * b.x + b.x * c.y - b.y * c.x + c.x * a.y - c.y * a.x;
  };

  const convexHull = function (points: FlyPoint[]) {
    if (points.length < 3) {
      return [];
    }
    const result: number[] = [];
    const func = function _func(ai: number, bi: number, index: number[]) {
      let maxd = 0;
      let maxdi = -1;
      const a = points[ai];
      const b = points[bi];
      const _index: number[] = [];
      for (let i = 0; i < index.length; ++i) {
        const c = points[index[i]];
        const d = -det(a, b, c);
        if (d > EPS) {
          _index.push(index[i]);
        }
        if (maxd < d - EPS) {
          maxd = d;
          maxdi = index[i];
        }
      }
      if (maxdi !== -1) {
        _func(ai, maxdi, _index);
        _func(maxdi, bi, _index);
      } else {
        result.push(ai);
      }
    };
    let minxi = 0;
    let maxxi = 0;
    const index: number[] = [];
    for (let i = 0; i < points.length; ++i) {
      index.push(i);
      if (points[minxi].x > points[i].x) {
        minxi = i;
      }
      if (points[maxxi].x < points[i].x) {
        maxxi = i;
      }
    }
    func(minxi, maxxi, index);
    func(maxxi, minxi, index);
    return result;
  };

  const triangulate2 = function (index: number[], line_indexes: number[][], line_edge_indexes: number[][], locations: FlyPoint[]) {
    if (index.length === 0) {
      return { edges: [], triangles: [] };
    }
    const data: { height: number; index: number }[][][] = [];
    const subtriangulate = function _subtriangulate(ai: number, bi: number, ci: number, index: number[]): number {
      const _i = [ai, bi, ci].sort(function (a, b) {
        return a - b;
      });
      if (data[_i[0]] === undefined) {
        data[_i[0]] = [];
      }
      if (data[_i[0]][_i[1] - _i[0]] === undefined) {
        data[_i[0]][_i[1] - _i[0]] = [];
      }
      if (data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]] === undefined) {
        const _index: number[] = [];
        for (let i = 0; i < index.length; ++i) {
          const detc = det(locations[ai], locations[bi], locations[index[i]]);
          const deta = det(locations[bi], locations[ci], locations[index[i]]);
          const detb = det(locations[ci], locations[ai], locations[index[i]]);
          if (deta > EPS && detb > EPS && detc > EPS) {
            _index.push(index[i]);
          }
        }
        let besth = 0;
        let besthi = -1;
        let i;
        for (i = 0; i < line_indexes.length; ++i) {
          const f0 = _index.indexOf(line_indexes[i][0]) !== -1;
          const f1 = _index.indexOf(line_indexes[i][1]) !== -1;
          if (f0 && !f1 && _i.indexOf(line_indexes[i][1]) === -1) {
            break;
          }
          if (f1 && !f0 && _i.indexOf(line_indexes[i][0]) === -1) {
            break;
          }
        }
        if (i < line_indexes.length) {
          besth = 0;
          besthi = -1;
        } else if (_index.length === 0) {
          const a = locations[ai];
          const b = locations[bi];
          const c = locations[ci];
          const s = Math.abs(det(a, b, c));
          const ch = s / distance(a, b);
          const ah = s / distance(b, c);
          const bh = s / distance(c, a);
          besth = Math.min(ah, bh, ch);
          besthi = -1;
        } else {
          let besths = 0;
          for (let il = 0; il < _index.length; ++il) {
            const ch = _subtriangulate(ai, bi, _index[il], _index);
            const ah = _subtriangulate(bi, ci, _index[il], _index);
            const bh = _subtriangulate(ci, ai, _index[il], _index);
            const _besth = Math.min(ah, bh, ch);
            const _besths = ah + bh + ch;
            if (besth < _besth || (Math.abs(besth - _besth) <= EPS && besths < _besths)) {
              besth = _besth;
              besths = _besths;
              besthi = _index[il];
            }
          }
        }
        data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]] = { height: besth, index: besthi };
      }
      return data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]].height;
    };
    const subindex: number[] = [];
    for (let i = 0; i < locations.length; ++i) {
      subindex.push(i);
    }
    const best: { height: number; length: number }[][] = [];
    best[1] = [];
    for (let k = 0; k < index.length - 1; ++k) {
      best[1][k] = { height: Infinity, length: -1 };
    }
    for (let len = 2; len <= index.length - 1; ++len) {
      best[len] = [];
      for (let k = 0; k < index.length - len; ++k) {
        let t = 0;
        let tlen = -1;
        let i;
        for (i = 0; i < line_edge_indexes.length; ++i) {
          const indexes = line_edge_indexes[i];
          const i0 = indexes[0],
            i1 = indexes[1];
          if ((k < i0 && i0 < k + len && (i1 < k || k + len < i1)) || (k < i1 && i1 < k + len && (i0 < k || k + len < i0))) {
            break;
          }
        }
        if (i >= line_edge_indexes.length) {
          for (let _len = 1; _len <= len - 1; ++_len) {
            const _t = Math.min(best[_len][k].height, best[len - _len][k + _len].height, subtriangulate(index[k], index[k + _len], index[k + len], subindex));
            if (t < _t) {
              t = _t;
              tlen = _len;
            }
          }
        }
        best[len][k] = { height: t, length: tlen };
      }
    }

    const edges: FlyEdge[] = [];
    const triangles: FlyTriangle[] = [];
    const makesubtriangulation = function _makesubtriangulation(ai: number, bi: number, ci: number, depth: number) {
      const _i = [ai, bi, ci].sort(function (a, b) {
        return a - b;
      });
      if (data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]].index === -1) {
        triangles.push(new flyLinks.Triangle(locations[ai], locations[bi], locations[ci], depth));
      } else {
        _makesubtriangulation(ai, bi, data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]].index, depth + 1);
        _makesubtriangulation(bi, ci, data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]].index, depth + 1);
        _makesubtriangulation(ci, ai, data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]].index, depth + 1);
        edges.push(new flyLinks.Edge(locations[ai], locations[data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]].index], depth));
        edges.push(new flyLinks.Edge(locations[bi], locations[data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]].index], depth));
        edges.push(new flyLinks.Edge(locations[ci], locations[data[_i[0]][_i[1] - _i[0]][_i[2] - _i[1]].index], depth));
      }
    };
    const maketriangulation = function _maketriangulation(len: number, a: number) {
      edges.push(new flyLinks.Edge(locations[index[a]], locations[index[a + len]], 0));
      if (best[len][a].length === -1) {
        return;
      }
      makesubtriangulation(index[a], index[a + best[len][a].length], index[a + len], 1);
      _maketriangulation(best[len][a].length, a);
      _maketriangulation(len - best[len][a].length, a + best[len][a].length);
    };
    if (best[index.length - 1][0].height > 0) {
      maketriangulation(index.length - 1, 0);
    } else {
      console.log('Fly links: no triangulation');
    }
    return { edges: edges, triangles: triangles };
  };

  const triangulate = function (locations: FlyPoint[], lines: L.Point[][]) {
    const index = convexHull(locations);
    const line_indexes = filterLines(locations, lines);
    const line_edge_indexes: number[][] = [];
    for (let i = 0; i < line_indexes.length; ++i) {
      const i0 = index.indexOf(line_indexes[i][0]);
      const i1 = index.indexOf(line_indexes[i][1]);
      if (i0 === -1 || i1 === -1) {
        continue;
      }
      line_edge_indexes.push([i0, i1]);
    }
    return triangulate2(index, line_indexes, line_edge_indexes, locations);
  };

  let edges: FlyEdge[] = [];
  let triangles: FlyTriangle[] = [];

  const lines: L.Point[][] = [];
  const drawTools: DrawTools | undefined = window.plugin.drawTools;
  if (drawTools) {
    const polylines: InstanceType<GeodesicLeaflet['GeodesicPolyline']>[] = [];
    drawTools.drawnItems.eachLayer(function (layer) {
      if (layer instanceof (L as unknown as GeodesicLeaflet).GeodesicPolyline) {
        polylines.push(layer);
      }
    });
    polylines.forEach(function (polyline) {
      if (!polyline._rings) {
        return;
      }
      const p = polyline._rings[0];
      for (let j = 1; j < p.length; ++j) {
        lines.push([p[j - 1], p[j]]);
      }
    });
  }

  const filterLines = function (points: L.Point[], lines: L.Point[][]) {
    const result: number[][] = [];
    const findPoint = function (points: L.Point[], point: L.Point) {
      for (let i = 0; i < points.length; ++i) {
        if (points[i].x === point.x && points[i].y === point.y) {
          return i;
        }
      }
      return -1;
    };
    for (let i = 0; i < lines.length; ++i) {
      const a = findPoint(points, lines[i][0]);
      if (a === -1) {
        continue;
      }
      const b = findPoint(points, lines[i][1]);
      if (b === -1) {
        continue;
      }
      result.push([a, b]);
    }
    return result;
  };

  let filters = drawTools && drawTools.getLocationFilters && drawTools.getLocationFilters();
  // fallback to map bounds if no drawn polygon (or no drawtools)
  if (!filters || !filters.length) {
    const bounds = window.map.getBounds();
    filters = [
      function (p: PortalMarker) {
        return bounds.contains(p.getLatLng());
      },
    ];
  }

  filters.forEach(function (filter) {
    const points: FlyPoint[] = [];
    for (const guid in window.portals) {
      const location = window.portals[guid] as PlacedPortal;
      if (filter(location)) {
        const point = location._point.clone() as FlyPoint;
        point.latlng = location._latlng;
        points.push(point);
      }
    }
    if (points.length >= flyLinks.MAX_PORTALS_TO_LINK) {
      // alert("Some polygon contains more than 100 portals.");
      return;
    }
    if (!points.length) return;
    const triangulation = triangulate(points, lines);
    edges = edges.concat(triangulation.edges);
    triangles = triangles.concat(triangulation.triangles);
  });

  edges.forEach(function (edge) {
    drawLink(edge.a, edge.b, {
      color: '#FF0000',
      opacity: 1,
      weight: 1.5,
      interactive: false,
      smoothFactor: 10,
      dashArray: [6, 4],
    });
  });

  triangles.forEach(function (triangle) {
    drawField(triangle.a, triangle.b, triangle.c, {
      stroke: false,
      fill: true,
      fillColor: '#FF0000',
      fillOpacity: 1 - Math.pow(0.85, triangle.depth),
      interactive: false,
    });
  });
};

flyLinks.Edge = function (this: FlyEdge, a: FlyPoint, b: FlyPoint, depth: number) {
  this.a = a;
  this.b = b;
  this.depth = depth;
} as unknown as FlyLinks['Edge'];

flyLinks.Triangle = function (this: FlyTriangle, a: FlyPoint, b: FlyPoint, c: FlyPoint, depth: number) {
  this.a = a;
  this.b = b;
  this.c = c;
  this.depth = depth;
} as unknown as FlyLinks['Triangle'];

function setup() {
  flyLinks.linksLayerGroup = new L.LayerGroup();
  flyLinks.fieldsLayerGroup = new L.LayerGroup();

  function update() {
    if (!window.map.hasLayer(flyLinks.linksLayerGroup) || !window.map.hasLayer(flyLinks.fieldsLayerGroup)) {
      flyLinks.updateLayer();
    }
  }
  flyLinks.linksLayerGroup.on('add', update);
  flyLinks.fieldsLayerGroup.on('add', update);

  window.addHook('mapDataRefreshEnd', function () {
    flyLinks.updateLayer();
  });

  window.map.on('moveend', function () {
    flyLinks.updateLayer();
  });

  const drawTools: DrawTools | undefined = window.plugin.drawTools;
  if (drawTools && drawTools.filterEvents) {
    drawTools.filterEvents.on('changed', flyLinks.updateLayer);
  }

  window.layerChooser.addOverlay(flyLinks.linksLayerGroup, 'Fly links', { default: false });
  window.layerChooser.addOverlay(flyLinks.fieldsLayerGroup, 'Fly fields', { default: false });
}
