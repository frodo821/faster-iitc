import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import { realLeaflet, createMap } from './boundary/_leaflet.js';

/* global IITC */

// the WebGL renderer, with the real Leaflet; jsdom has no WebGL, so these specs check what goes into the buffers
// and the view transform, not the pixels (see test/boundary/path_renderers.spec.js for what plugins see)

const { L, window: win } = realLeaflet();
let GLVectorLayer;
{
  const stubL = globalThis.L;
  globalThis.L = L;
  globalThis.IITC.map ||= {};
  try {
    await import('../core/external/rbush.min.js');
    await import('../core/external/earcut.min.js');
    await import('../core/code/map_vectors.js');
    await import('../core/code/map_vectors_gl.js');
    GLVectorLayer = IITC.map.GLVectorLayer;
  } finally {
    globalThis.L = stubL;
  }
}

const PORTAL = [36.1, 140.1];

describe('IITC.map.GLVectorLayer', () => {
  let stubL;
  let map;
  let layer;

  before(() => {
    stubL = globalThis.L;
    globalThis.L = L;
  });
  after(() => {
    globalThis.L = stubL;
  });
  beforeEach(() => {
    map = createMap(L, win);
    layer = new GLVectorLayer();
  });
  afterEach(() => {
    map.remove();
  });

  const circleAt = (latlng, options) => L.circleMarker(latlng, { radius: 10, weight: 2, renderer: layer, ...options }).addTo(map);
  // the canvas pixel a buffer position is drawn at, as the vertex shaders compute it
  const drawnAt = (x, y) => {
    const view = layer._view();
    return L.point(x * view.scale + view.offset.x, y * view.scale + view.offset.y);
  };
  const circles = () => {
    const floats = layer._built.circle.view();
    return Array.from({ length: floats.length / 14 }, (_, i) => Array.from(floats.subarray(i * 14, i * 14 + 14)));
  };
  const expectClose = (a, b) => {
    expect(a.x).to.be.closeTo(b.x, 0.01);
    expect(a.y).to.be.closeTo(b.y, 0.01);
  };

  describe('view transform', () => {
    // the exact container point of a latlng (Leaflet rounds it), in the canvas, which reaches beyond the view
    // by the padding
    const inCanvas = (latlng) => {
      const layerPoint = map.project(latlng, map.getZoom()).subtract(map.getPixelOrigin());
      return map.layerPointToContainerPoint(layerPoint).add(map.getSize().multiplyBy(layer.options.padding).round());
    };

    it('draws a circle at its container point', () => {
      circleAt(PORTAL);
      layer._render();
      const [x, y] = circles()[0];
      expectClose(drawnAt(x, y), inCanvas(PORTAL));
    });

    it('follows pans and zooms without rebuilding the buffers', () => {
      circleAt(PORTAL);
      layer._render();
      const builds = layer.stats.builds;
      const [x, y] = circles()[0];

      map.panBy([137, -53], { animate: false });
      expectClose(drawnAt(x, y), inCanvas(PORTAL));
      map.setZoom(17, { animate: false });
      expectClose(drawnAt(x, y), inCanvas(PORTAL));
      expect(layer.stats.builds).to.equal(builds);
    });

    it('follows a pinch, which fires zoom alone', () => {
      circleAt(PORTAL);
      layer._render();
      // as TouchZoom moves the map: map._move from requestAnimationFrame, its timestamp in supressEvent
      map._move(map.getCenter(), 16.4, { pinch: true, round: false }, 1234.5);
      expect(layer._drawZoom).to.equal(16.4);
      const [x, y] = circles()[0];
      expectClose(drawnAt(x, y), inCanvas(PORTAL));
    });

    it('places the canvas over the view, grown by the padding', () => {
      circleAt(PORTAL);
      map.panBy([40, 20], { animate: false });
      const view = layer._view();
      const pad = map.getSize().multiplyBy(layer.options.padding).round();
      expect(view.topLeft).to.deep.equal(map.containerPointToLayerPoint([0, 0]).subtract(pad));
      expect(view.size).to.deep.equal(map.getSize().add(pad.multiplyBy(2)));
    });

    it('rebuilds around the view once it is far from the origin of the buffers', () => {
      circleAt(PORTAL);
      layer._render();
      const builds = layer.stats.builds;
      map.setView([35, 139], 17, { animate: false });
      expect(layer.stats.builds).to.equal(builds + 1);
    });
  });

  describe('buffers', () => {
    it('takes radius, weight, dashes and colors from the style of a circle', () => {
      circleAt(PORTAL, { color: '#ff0000', fillColor: '#00ff00', fillOpacity: 0.5, opacity: 0.8, dashArray: '1,2', weight: 1 });
      layer._render();
      const [, , radius, weight, dash, gap, ...colors] = circles()[0];
      expect([radius, weight, dash, gap]).to.deep.equal([10, 1, 1, 2]);
      expect(colors.map((c) => Math.round(c * 100) / 100)).to.deep.equal([0, 1, 0, 0.5, 1, 0, 0, 0.8]);
    });

    it('leaves out the fill or the stroke a circle does not have', () => {
      circleAt(PORTAL, { fill: false });
      circleAt(PORTAL, { stroke: false, fill: true });
      layer._render();
      const [noFill, noStroke] = circles();
      expect(noFill[9]).to.equal(0);
      expect([noStroke[3], noStroke[13]]).to.deep.equal([0, 0]);
    });

    it('orders circles as drawn: by addition, then bringToFront', () => {
      const first = circleAt(PORTAL, { radius: 5 });
      circleAt(PORTAL, { radius: 6 });
      layer._render();
      expect(circles().map((c) => c[2])).to.deep.equal([5, 6]);
      first.bringToFront();
      layer._render();
      expect(circles().map((c) => c[2])).to.deep.equal([6, 5]);
    });

    it('fills polygons below lines, and lines below circles', () => {
      circleAt(PORTAL);
      L.polyline([PORTAL, [36.101, 140.101]], { renderer: layer, weight: 2 }).addTo(map);
      L.polygon([PORTAL, [36.101, 140.101], [36.099, 140.102]], { renderer: layer, stroke: false, fillOpacity: 0.25 }).addTo(map);
      layer._render();
      const { fill, outline, line, circle } = layer._batches;
      // one triangle, one segment, no outline as the polygon has no stroke
      expect([fill.count, outline.count, line.count, circle.count]).to.deep.equal([3, 0, 1, 1]);
    });

    describe('polygon fill', () => {
      // the area covered by the triangles of the fill buffer, and by the polygon, in pixels at the current zoom
      const filledArea = () => {
        const f = layer._built.fill.view();
        const scale = layer._view().scale;
        let area = 0;
        for (let i = 0; i < f.length; i += 18) {
          const [ax, ay, bx, by, cx, cy] = [f[i], f[i + 1], f[i + 6], f[i + 7], f[i + 12], f[i + 13]];
          area += Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
        }
        return area * scale * scale;
      };
      const ringArea = (latlngs) => {
        const p = latlngs.map((ll) => map.project(ll, map.getZoom()));
        let a = 0;
        for (let i = 0; i < p.length; i++) {
          const q = p[(i + 1) % p.length];
          a += p[i].x * q.y - q.x * p[i].y;
        }
        return Math.abs(a) / 2;
      };
      const polygon = (latlngs) => L.polygon(latlngs, { renderer: layer, stroke: false }).addTo(map);

      // an L shape: a fan from its first point or its center would cover the notch
      const L_SHAPE = [
        [36.1, 140.1],
        [36.1, 140.103],
        [36.101, 140.103],
        [36.101, 140.101],
        [36.103, 140.101],
        [36.103, 140.1],
      ];
      const OUTER = [
        [36.1, 140.1],
        [36.1, 140.104],
        [36.104, 140.104],
        [36.104, 140.1],
      ];
      const HOLE = [
        [36.101, 140.101],
        [36.101, 140.103],
        [36.103, 140.103],
        [36.103, 140.101],
      ];

      it('fills a concave polygon exactly', () => {
        polygon(L_SHAPE);
        layer._render();
        expect(filledArea()).to.be.closeTo(ringArea(L_SHAPE), ringArea(L_SHAPE) * 1e-4);
      });

      it('leaves the holes of a polygon empty', () => {
        polygon([OUTER, HOLE]);
        layer._render();
        const expected = ringArea(OUTER) - ringArea(HOLE);
        expect(filledArea()).to.be.closeTo(expected, expected * 1e-4);
      });

      it('fills each polygon of a multipolygon', () => {
        polygon([[OUTER, HOLE], [L_SHAPE.map(([lat, lng]) => [lat + 0.01, lng])]]);
        layer._render();
        const expected = ringArea(OUTER) - ringArea(HOLE) + ringArea(L_SHAPE);
        expect(filledArea()).to.be.closeTo(expected, expected * 1e-4);
      });

      it('cuts a polygon into triangles once, until its points change', () => {
        const p = polygon(L_SHAPE);
        layer._render();
        const item = layer._items.get(L.stamp(p));
        const first = item.triangles;
        p.setStyle({ fillColor: '#f00' });
        layer._render();
        expect(item.triangles).to.equal(first);
        p.setLatLngs(OUTER);
        layer._render();
        expect(item.triangles).to.not.equal(first);
      });
    });

    it('drops a removed path from the buffers', () => {
      const m = circleAt(PORTAL);
      layer._render();
      m.remove();
      layer._render();
      expect(layer._batches.circle.count).to.equal(0);
    });
  });

  describe('lines', () => {
    const segments = (name = 'line') => {
      const floats = layer._built[name].view();
      return Array.from({ length: floats.length / 20 }, (_, i) => Array.from(floats.subarray(i * 20, i * 20 + 20)));
    };
    const B = [36.1, 140.102];
    const C = [36.102, 140.102];

    it('joins segments at the bisector of their directions, with no joint at the ends of a line', () => {
      L.polyline([PORTAL, B, C], { renderer: layer }).addTo(map);
      layer._render();
      const [first, second] = segments();
      // east, then north: the bisector points north east, shared by both segments
      expect(first.slice(12, 14)).to.deep.equal([0, 0]);
      expect(first[14]).to.be.closeTo(Math.SQRT1_2, 1e-6);
      expect(first[15]).to.be.closeTo(-Math.SQRT1_2, 1e-6);
      expect(second.slice(12, 14)).to.deep.equal(first.slice(14, 16));
      expect(second.slice(14, 16)).to.deep.equal([0, 0]);
    });

    it('measures the distance along each ring, for the dashes', () => {
      L.polyline([PORTAL, B, C], { renderer: layer }).addTo(map);
      layer._render();
      const [first, second] = segments();
      expect(first[5]).to.equal(0);
      expect(second[5]).to.be.closeTo(first[2] - first[0], 1e-9);
    });

    it('closes the rings of polygon outlines, every segment joined', () => {
      L.polygon([PORTAL, B, C], { renderer: layer, fill: false }).addTo(map);
      layer._render();
      const outline = segments('outline');
      expect(outline).to.have.length(3);
      for (const segment of outline) expect(segment.slice(12, 16)).to.not.include.members([0]);
    });

    it('takes the cap and the dash array, repeating an odd one', () => {
      L.polyline([PORTAL, B], { renderer: layer, lineCap: 'butt', dashArray: '0,2,7,4' }).addTo(map);
      L.polyline([PORTAL, B], { renderer: layer, dashArray: '5,8' }).addTo(map);
      L.polyline([PORTAL, B], { renderer: layer, lineCap: 'square', dashArray: '3' }).addTo(map);
      layer._render();
      expect(segments().map((s) => [s[6], ...s.slice(16)])).to.deep.equal([
        [0, 0, 2, 7, 4],
        [1, 5, 8, 5, 8],
        [2, 3, 3, 3, 3],
      ]);
    });
  });

  describe('plugin paths', () => {
    beforeEach(() => {
      layer = GLVectorLayer.forPlugins();
    });

    it('draws paths of any kind in the order they are added', () => {
      L.polygon([PORTAL, [36.101, 140.101], [36.099, 140.102]], { renderer: layer }).addTo(map);
      circleAt(PORTAL);
      L.polyline([PORTAL, [36.101, 140.101]], { renderer: layer }).addTo(map);
      layer._render();
      expect(layer._commands.map((c) => c.name)).to.deep.equal(['fill', 'outline', 'circle', 'line']);
    });

    it('keeps the radius of an L.Circle in units, so that it scales with the map', () => {
      const circle = L.circle(PORTAL, { radius: 100, renderer: layer }).addTo(map);
      layer._render();
      const radius = circles()[0][2];
      expect(radius).to.be.below(0);
      expect(-radius * layer._view().scale).to.be.closeTo(circle._radius, 0.01);
    });

    it('hides its canvas while it has no paths', () => {
      map.addLayer(layer);
      expect(layer.getContainer().style.display).to.equal('none');
      circleAt(PORTAL);
      layer._render();
      expect(layer.getContainer().style.display).to.equal('');
    });

    it('becomes the renderer of the map and of L.canvas once installed', () => {
      const canvas = L.canvas;
      try {
        GLVectorLayer.installForPlugins(map);
        const line = L.polyline([PORTAL, [36.101, 140.101]]).addTo(map);
        expect(line._renderer).to.be.instanceOf(GLVectorLayer);
        expect(L.canvas({ pane: 'markerPane' }).options.pane).to.equal('markerPane');
        expect(L.canvas()).to.be.instanceOf(GLVectorLayer);
      } finally {
        L.canvas = canvas;
      }
    });
  });

  describe('parseColor', () => {
    const parse = (s) => GLVectorLayer.parseColor(s).map((c) => Math.round(c * 1000) / 1000);

    it('reads hex colors, with or without alpha', () => {
      expect(parse('#f0f')).to.deep.equal([1, 0, 1, 1]);
      expect(parse('#03DC03')).to.deep.equal([0.012, 0.863, 0.012, 1]);
      expect(parse('#ff000080')).to.deep.equal([1, 0, 0, 0.502]);
    });

    it('reads rgb and rgba', () => {
      expect(parse('rgb(255, 0, 0)')).to.deep.equal([1, 0, 0, 1]);
      expect(parse('rgba(0,0,255,0.5)')).to.deep.equal([0, 0, 1, 0.5]);
    });

    it('falls back to black for what it cannot read', () => {
      expect(parse(undefined)).to.deep.equal([0, 0, 0, 1]);
    });
  });
});
