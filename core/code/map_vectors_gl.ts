/**
 * @file A Leaflet renderer that draws portals, links and fields with WebGL 2, in one canvas over the view.
 *
 * The tiled renderer (map_vectors.js) keeps its drawing in canvas tiles; on mobile, the cost that remains is
 * the browser compositing and uploading those tiles while the map moves. This renderer keeps the geometry on the
 * GPU instead, and draws it again at each frame of a move: a pan or a pinch only changes the view transform.
 *
 * As with the tiled renderer, the paths stay ordinary Leaflet layers that name this layer as their `renderer`;
 * the index, the hit test and the renderer interface are shared (IITC.map.VectorIndex).
 *
 * Polygons are cut into triangles with earcut, holes included. Lines have round joins, the caps of their
 * `lineCap`, and dashes of up to four entries; each pixel of a line is drawn once, so translucent lines have no
 * darker joints. Differences with the canvas drawing: `lineJoin` is always round, longer dash arrays keep their
 * first four entries, and polygons that cross themselves are filled as earcut makes them, not by the even-odd rule.
 *
 * `GLVectorLayer.forPlugins()` makes one that stands for the Leaflet canvas renderers of the paths of plugins:
 * paths of any kind drawn in the order they are added, their screen geometry kept as Leaflet keeps it, and clicks
 * on lines and polygons.
 */

import type { IndexItem, LatLngTree, ProjectedCRS, VectorIndexLayer, VectorIndexOptions, VectorLayerClass, VectorMap } from './map_vectors';

/** A color as red, green, blue and alpha, from 0 to 1. */
type RGBA = [number, number, number, number];

type Earcut = (coords: ArrayLike<number>, holes?: number[], dimensions?: number) => number[];

declare global {
  // core/external/earcut.js, when it is loaded: a function, or a module whose default is one
  var earcut: (Earcut & { default?: Earcut }) | undefined;

  interface IITCMap {
    GLVectorLayer: GLVectorLayerClass;
  }
}

interface GLVectorLayerOptions extends VectorIndexOptions {
  padding: number;
  maxRatio: number;
  hitPaths: boolean;
  leafletGeometry: boolean;
  orderByKind: boolean;
}

type ProgramName = 'fill' | 'line' | 'circle';
type UniformName = 'u_offset' | 'u_scale' | 'u_size' | 'u_ratio';
type BatchName = 'fill' | 'outline' | 'line' | 'circle';

interface Program {
  program: WebGLProgram;
  uniforms: Record<UniformName, WebGLUniformLocation | null>;
}

/** A vertex array and its buffer of instances (or vertices); `at(first)` points the attributes at an instance. */
interface Batch {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  count: number;
  at(instance: number): void;
  based: number;
}

/** A draw call: a run of instances (or vertices) of a batch. */
interface Command {
  name: BatchName;
  first: number;
  count: number;
}

/** IITC.map.GLVectorLayer, as its methods see it. */
interface GLVectorLayer extends VectorIndexLayer {
  options: GLVectorLayerOptions;
  _container: HTMLCanvasElement;
  _gl: WebGL2RenderingContext | undefined;
  _programs: Record<ProgramName, Program>;
  _batches: Record<BatchName, Batch>;
  _commands: Command[];
  _built: Record<BatchName, Floats>;
  /** unit position the buffers are relative to */
  _origin: L.Point | undefined;
  _ratio: number;
  _dirty: boolean;
  _empty: boolean | undefined;
  _frame: number | undefined;
  _drawCenter: L.LatLng | undefined;
  _drawZoom: number | undefined;
  _zoomAnimated: boolean | undefined;
  stats: { builds: number; buildMs: number; draws: number; drawMs: number };

  initialize(options?: Partial<GLVectorLayerOptions>): void;
  onAdd(map: VectorMap): void;
  onRemove(map: VectorMap): void;
  getContainer(): HTMLCanvasElement;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each handler takes its own event
  getEvents(): Record<string, (this: GLVectorLayer, e: any) => void>;
  redraw(): GLVectorLayer;
  _onZoomEnd(): void;
  _onMoveEnd(): void;
  _updatePaths(project: boolean): void;
  _schedule(): void;
  _initGL(): void;
  _build(): void;
  _view(): { topLeft: L.Point; size: L.Point; scale: number; offset: L.Point };
  _render(): void;
  _onAnimZoom(e: L.ZoomAnimEvent): void;
}

interface GLVectorLayerStatics {
  isSupported(): boolean;
  parseColor(str: string): RGBA;
  forPlugins(options?: { pane?: string; tolerance?: number }): GLVectorLayer;
  installForPlugins(map: VectorMap): void;
}

type GLVectorLayerClass = VectorLayerClass<GLVectorLayer, GLVectorLayerOptions> & GLVectorLayerStatics;

type GLVectorLayerProps = Partial<GLVectorLayer> & {
  includes: unknown;
  statics: GLVectorLayerStatics & ThisType<GLVectorLayerClass>;
} & ThisType<GLVectorLayer>;

// floats per instance or vertex of each batch
const CIRCLE_FLOATS = 14; // x, y, radius, weight, dash, gap, fill rgba, stroke rgba
const LINE_FLOATS = 20; // x0, y0, x1, y1, weight, distance, cap, 0, rgba, joins at both ends, dash array
const FILL_FLOATS = 6; // x, y, rgba

// rebuilds the buffers when the view is this far, in pixels, from their origin, to keep float32 precision
const MAX_ORIGIN_DISTANCE = 1 << 15;

const VIEW = `
uniform vec2 u_offset; // pixel of the origin of the buffers, in the canvas
uniform float u_scale; // pixels per unit at the drawn zoom
uniform vec2 u_size; // canvas size, in CSS pixels
vec4 clip(vec2 p) {
  return vec4(p.x / u_size.x * 2.0 - 1.0, 1.0 - p.y / u_size.y * 2.0, 0.0, 1.0);
}
`;

const CIRCLE_VS = `#version 300 es
${VIEW}
uniform float u_ratio;
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec2 a_pos;
layout(location = 2) in vec4 a_geo; // radius (in units when negative), weight, dash, gap
layout(location = 3) in vec4 a_fill;
layout(location = 4) in vec4 a_stroke;
out vec2 v_local;
flat out vec4 v_geo;
flat out vec4 v_fill;
flat out vec4 v_stroke;
void main() {
  float radius = a_geo.x < 0.0 ? -a_geo.x * u_scale : a_geo.x;
  float extent = radius + a_geo.y * 0.5 + 1.0 / u_ratio;
  v_local = a_corner * extent;
  v_geo = vec4(radius, a_geo.yzw);
  v_fill = a_fill;
  v_stroke = a_stroke;
  gl_Position = clip(a_pos * u_scale + u_offset + v_local);
}`;

const CIRCLE_FS = `#version 300 es
precision highp float;
uniform float u_ratio;
in vec2 v_local;
flat in vec4 v_geo;
flat in vec4 v_fill;
flat in vec4 v_stroke;
out vec4 color;
void main() {
  float d = length(v_local);
  float r = v_geo.x;
  float w = v_geo.y;
  float fill = v_fill.a * clamp((r - d) * u_ratio + 0.5, 0.0, 1.0);
  float stroke = w > 0.0 ? v_stroke.a * clamp((w * 0.5 - abs(d - r)) * u_ratio + 0.5, 0.0, 1.0) : 0.0;
  if (v_geo.z > 0.0) {
    // dashes along the circle, from the east clockwise, as the canvas strokes an arc
    float angle = atan(v_local.y, v_local.x);
    if (angle < 0.0) angle += 6.28318531;
    stroke *= step(mod(angle * r, v_geo.z + v_geo.w), v_geo.z);
  }
  float a = stroke + fill * (1.0 - stroke);
  if (a <= 0.0) discard;
  color = vec4(v_stroke.rgb * stroke + v_fill.rgb * fill * (1.0 - stroke), a);
}`;

// a segment of a line, in a frame along it from its start: it draws the pixels on its side of the bisectors of
// the joints at its ends, so that the segments of a line meet without overlapping
const LINE_VS = `#version 300 es
${VIEW}
uniform float u_ratio;
layout(location = 0) in vec2 a_corner; // along (0 or 1), across (-1 or 1)
layout(location = 1) in vec4 a_ends;
layout(location = 2) in vec4 a_style; // weight, distance from the start of the line in units, cap, -
layout(location = 3) in vec4 a_color;
layout(location = 4) in vec4 a_joins; // bisector normals at both ends, zero at the ends of the line
layout(location = 5) in vec4 a_dash;
out vec2 v_local;
flat out float v_half;
flat out float v_len;
flat out float v_dist;
flat out float v_cap;
flat out vec4 v_joins;
flat out vec4 v_dash;
flat out vec4 v_color;
void main() {
  vec2 p0 = a_ends.xy * u_scale + u_offset;
  vec2 p1 = a_ends.zw * u_scale + u_offset;
  vec2 d = p1 - p0;
  float len = length(d);
  vec2 dir = len > 0.0 ? d / len : vec2(1.0, 0.0);
  vec2 normal = vec2(-dir.y, dir.x);
  v_half = a_style.x * 0.5;
  v_len = len;
  v_dist = a_style.y * u_scale;
  v_cap = a_style.z;
  v_joins = vec4(dot(a_joins.xy, dir), dot(a_joins.xy, normal), dot(a_joins.zw, dir), dot(a_joins.zw, normal));
  v_dash = a_dash;
  v_color = a_color;
  float extent = v_half + 1.0 / u_ratio;
  v_local = vec2(a_corner.x * len + (a_corner.x * 2.0 - 1.0) * extent, a_corner.y * extent);
  gl_Position = clip(p0 + dir * v_local.x + normal * v_local.y);
}`;

const LINE_FS = `#version 300 es
precision highp float;
uniform float u_ratio;
in vec2 v_local;
flat in float v_half;
flat in float v_len;
flat in float v_dist;
flat in float v_cap;
flat in vec4 v_joins;
flat in vec4 v_dash;
flat in vec4 v_color;
out vec4 color;
float aa(float x) {
  return clamp(x * u_ratio + 0.5, 0.0, 1.0);
}
// coverage of a cap reaching x pixels past the end: 0 butt, 1 round, 2 square
float cap(float x, float u, float across) {
  if (v_cap < 0.5) return across * aa(-x);
  if (v_cap < 1.5) return aa(v_half - length(vec2(x, u)));
  return across * aa(v_half - x);
}
// part of the pixel at m that an interval [a, b] covers along the line
float box(float m, vec2 i) {
  float h = 0.5 / u_ratio;
  return clamp((min(i.y, m + h) - max(i.x, m - h)) * u_ratio, 0.0, 1.0);
}
float outside(float m, vec2 i) {
  return max(i.x - m, m - i.y);
}
void main() {
  float t = v_local.x;
  float u = v_local.y;
  bool end0 = v_joins.xy == vec2(0.0);
  bool end1 = v_joins.zw == vec2(0.0);
  if (!end0 && dot(vec2(t, u), v_joins.xy) < 0.0) discard;
  if (!end1 && dot(vec2(t - v_len, u), v_joins.zw) >= 0.0) discard;
  float across = aa(v_half - abs(u));
  float c;
  if (t < 0.0) c = end0 ? cap(-t, u, across) : aa(v_half - length(vec2(t, u)));
  else if (t > v_len) c = end1 ? cap(t - v_len, u, across) : aa(v_half - length(vec2(t - v_len, u)));
  else c = across;
  float period = v_dash.x + v_dash.y + v_dash.z + v_dash.w;
  if (period > 0.0) {
    float m = mod(v_dist + t, period);
    vec2 i0 = vec2(0.0, v_dash.x);
    vec2 i1 = vec2(v_dash.x + v_dash.y, v_dash.x + v_dash.y + v_dash.z);
    vec2 i2 = i0 + period;
    vec2 i3 = i1 - period;
    float d;
    if (v_cap < 0.5) {
      d = across * min(box(m, i0) + box(m, i1) + box(m, i2) + box(m, i3), 1.0);
    } else {
      float o = min(min(outside(m, i0), outside(m, i1)), min(outside(m, i2), outside(m, i3)));
      d = o <= 0.0 ? across : v_cap < 1.5 ? aa(v_half - length(vec2(o, u))) : across * aa(v_half - o);
    }
    c = min(c, d);
  }
  float a = v_color.a * c;
  if (a <= 0.0) discard;
  color = vec4(v_color.rgb * a, a);
}`;

const FILL_VS = `#version 300 es
${VIEW}
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec4 a_color;
flat out vec4 v_color;
void main() {
  v_color = a_color;
  gl_Position = clip(a_pos * u_scale + u_offset);
}`;

const FILL_FS = `#version 300 es
precision highp float;
flat in vec4 v_color;
out vec4 color;
void main() {
  color = vec4(v_color.rgb * v_color.a, v_color.a);
}`;

// --- colors ---

const colorCache = new Map<string, RGBA>();
let colorContext: CanvasRenderingContext2D | null | undefined;

const parseHex = (hex: string): RGBA | undefined => {
  if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) return undefined;
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4), hex.length === 8 ? n(6) : 1];
};

const parseRgb = (str: string): RGBA | undefined => {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i.exec(str);
  if (!m) return undefined;
  const alpha = m[4] === undefined ? 1 : m[5] ? +m[4] / 100 : +m[4];
  return [+m[1] / 255, +m[2] / 255, +m[3] / 255, alpha];
};

/**
 * A CSS color as red, green, blue and alpha from 0 to 1; names and other forms go through a 2D canvas
 *
 * @memberof IITC.map.GLVectorLayer
 * @param {string} str
 * @returns {number[]}
 */
const parseColor = (str: string): RGBA => {
  let rgba = colorCache.get(str);
  if (rgba) return rgba;
  const s = String(str || '').trim();
  rgba = s[0] === '#' ? parseHex(s.slice(1)) : parseRgb(s);
  if (!rgba) {
    colorContext ||= document.createElement('canvas').getContext('2d');
    let normal: string | CanvasGradient | CanvasPattern | undefined;
    if (colorContext) {
      colorContext.fillStyle = '#000000';
      colorContext.fillStyle = s;
      normal = colorContext.fillStyle;
    }
    rgba = typeof normal === 'string' ? (normal[0] === '#' ? parseHex(normal.slice(1)) : parseRgb(normal)) : undefined;
    rgba ||= [0, 0, 0, 1];
  }
  if (colorCache.size > 4096) colorCache.clear();
  colorCache.set(str, rgba);
  return rgba;
};

// --- WebGL helpers ---

const compile = (gl: WebGL2RenderingContext, vs: string, fs: string): Program => {
  const program = gl.createProgram() as WebGLProgram;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as Array<[number, string]>) {
    const shader = gl.createShader(type) as WebGLShader;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`GLVectorLayer shader: ${gl.getShaderInfoLog(shader)}`);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`GLVectorLayer program: ${gl.getProgramInfoLog(program)}`);
  const uniforms = {} as Program['uniforms'];
  for (const name of ['u_offset', 'u_scale', 'u_size', 'u_ratio'] as UniformName[]) uniforms[name] = gl.getUniformLocation(program, name);
  return { program, uniforms };
};

// a vertex array of a static corner buffer and an instance (or vertex) buffer, with float attributes of the given
// sizes; `at(first)` points the attributes at an instance, as WebGL 2 draws instances from the first one
const createBatch = (gl: WebGL2RenderingContext, corners: number[] | null, sizes: number[], instanced: boolean): Batch => {
  const vao = gl.createVertexArray() as WebGLVertexArrayObject;
  gl.bindVertexArray(vao);
  let location = 0;
  if (corners) {
    const cornerBuffer = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    location++;
  }
  const buffer = gl.createBuffer() as WebGLBuffer;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const stride = sizes.reduce((a, b) => a + b, 0) * 4;
  let offset = 0;
  for (const size of sizes) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
    if (instanced) gl.vertexAttribDivisor(location, 1);
    offset += size * 4;
    location++;
  }
  gl.bindVertexArray(null);
  const first = corners ? 1 : 0;
  const at = (instance: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let off = instance * stride;
    sizes.forEach((size, k) => {
      gl.vertexAttribPointer(first + k, size, gl.FLOAT, false, stride, off);
      off += size * 4;
    });
  };
  return { vao, buffer, count: 0, at, based: 0 };
};

// --- lines ---

const CAPS: Record<string, number> = { butt: 0, round: 1, square: 2 };

// the dash array of a path as four entries: dash, gap, dash, gap, as the canvas repeats an odd one
const dashOf = (dashArray: number[] | null | undefined): number[] | undefined => {
  if (!dashArray || !dashArray.length) return undefined;
  const list = dashArray.length % 2 ? [...dashArray, ...dashArray] : dashArray;
  if (list.some((n) => !(n >= 0)) || !list.some((n) => n > 0)) return undefined;
  return list.length === 2 ? [list[0], list[1], list[0], list[1]] : list.slice(0, 4);
};

// the unit bisector normal of a joint between directions a and b, along them
const bisector = (ax: number, ay: number, bx: number, by: number): [number, number] => {
  let x = ax + bx;
  let y = ay + by;
  const len = Math.hypot(x, y);
  if (len < 1e-9) {
    x = bx;
    y = by;
  } else {
    x /= len;
    y /= len;
  }
  return [x, y];
};

// --- polygons ---

// the number of rings of each polygon (an outer ring and its holes) in the latlngs of a polygon layer, in the order
// the vector index keeps its rings
const ringGroups = (latlngs: LatLngTree, out: number[]): number[] => {
  if (!latlngs || !latlngs.length) return out;
  if (L.LineUtil.isFlat(latlngs as L.LatLng[])) {
    out.push(1);
  } else if (L.LineUtil.isFlat(latlngs[0] as L.LatLng[])) {
    const count = (latlngs as LatLngTree[]).filter((ring) => ring && ring.length).length;
    if (count) out.push(count);
  } else {
    for (const polygon of latlngs as LatLngTree[]) ringGroups(polygon, out);
  }
  return out;
};

// the triangles that fill a polygon item, as indices into its rings joined, cached until its rings change.
// earcut fills each polygon with its holes cut out; without it, rings are filled as fans from their center
const trianglesOf = (item: IndexItem) => {
  if (item.triangles && item.triangles.rings === item.rings) return item.triangles;
  const earcut = globalThis.earcut && (globalThis.earcut.default || globalThis.earcut);
  const total = item.rings.reduce((n, ring) => n + ring.length, 0);
  const coords = new Float64Array(total);
  const indices: number[] = [];
  let ring = 0;
  let offset = 0;
  for (const count of ringGroups(item.layer._latlngs, [])) {
    const start = offset;
    const holes: number[] = [];
    for (let k = 0; k < count && ring < item.rings.length; k++, ring++) {
      if (k) holes.push((offset - start) / 2);
      coords.set(item.rings[ring], offset);
      offset += item.rings[ring].length;
    }
    const first = start / 2;
    if (typeof earcut === 'function') {
      for (const index of earcut(coords.subarray(start, offset), holes)) indices.push(first + index);
    } else {
      // fans from the first point of the outer ring
      const n = (holes.length ? holes[0] : (offset - start) / 2) - 1;
      for (let j = 1; j < n; j++) indices.push(first, first + j, first + j + 1);
    }
  }
  item.triangles = { rings: item.rings, coords, indices };
  return item.triangles;
};

// a growable float array
class Floats {
  declare data: Float32Array;
  declare length: number;
  constructor() {
    this.data = new Float32Array(1024);
    this.length = 0;
  }
  reserve(n: number) {
    if (this.length + n <= this.data.length) return;
    let size = this.data.length * 2;
    while (size < this.length + n) size *= 2;
    const data = new Float32Array(size);
    data.set(this.data.subarray(0, this.length));
    this.data = data;
  }
  view() {
    return this.data.subarray(0, this.length);
  }
}

/**
 * WebGL 2 renderer for the portals, links and fields of IITC.
 *
 * It is a layer of the map, and a renderer for the paths whose `renderer` option names it.
 *
 * @memberof IITC.map
 * @class GLVectorLayer
 * @extends L.Layer
 */
IITC.map.GLVectorLayer = L.Layer.extend({
  includes: IITC.map.VectorIndex,

  options: {
    pane: 'iitcVectorPane',
    // z-index of the pane, created when missing
    paneZIndex: 390,
    // whether DOM events of the map reach the interactive circle markers of this layer
    hitTest: true,
    // the canvas reaches beyond the view by this part of its size on each side, as in L.Renderer, so a zoom out
    // animation shows something at its borders
    padding: 0.1,
    // device pixels per CSS pixel, at most
    maxRatio: 3,
    // added to the click tolerance of paths, as the option of the Leaflet renderers
    tolerance: 0,
    // whether clicks reach lines and polygons too, not only circle markers
    hitPaths: false,
    // whether paths keep the screen geometry Leaflet gives them (`_parts`, `_pxBounds`), as plugins may read it
    leafletGeometry: false,
    // whether all fields are drawn below all links, below all portals; off, the order paths are added in
    orderByKind: true,
  },

  statics: {
    /**
     * @returns {boolean} Whether the browser offers WebGL 2
     */
    isSupported: function () {
      try {
        return !!document.createElement('canvas').getContext('webgl2');
      } catch {
        return false;
      }
    },
    parseColor,

    /**
     * A layer that stands for a Leaflet canvas renderer of the paths of plugins
     *
     * @param {Object} [options] - as of `L.canvas`, the pane above all
     * @returns {IITC.map.GLVectorLayer}
     */
    forPlugins: function (options) {
      const { pane, tolerance } = options || {};
      return new this({
        pane: pane || 'overlayPane',
        tolerance: tolerance || 0,
        hitPaths: true,
        leafletGeometry: true,
        orderByKind: false,
      });
    },

    /**
     * Makes the renderers the map creates for paths, and those plugins create with `L.canvas`, GL layers
     *
     * @param {L.Map} map
     */
    installForPlugins: function (map) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias -- the class, for the factories below
      const GLVectorLayer = this;
      map._createRenderer = (options) => GLVectorLayer.forPlugins(options);
      (L as unknown as { canvas: typeof L.canvas }).canvas = (options?: L.RendererOptions) => GLVectorLayer.forPlugins(options) as unknown as L.Canvas;
    },
  },

  initialize: function (options) {
    L.setOptions(this, options);
    this._initIndex();
    this._ratio = Math.min(window.devicePixelRatio || 1, this.options.maxRatio);
    this._dirty = true;
    this.stats = { builds: 0, buildMs: 0, draws: 0, drawMs: 0 };
  },

  onAdd: function (map) {
    if (!map.getPane(this.options.pane)) map.createPane(this.options.pane).style.zIndex = String(this.options.paneZIndex);
    this._crs = map.options.crs as ProjectedCRS;

    const canvas = (this._container = document.createElement('canvas'));
    canvas.className = 'leaflet-zoom-animated iitc-gl-vectors';
    // events go to the map container below, and reach the portals through the hit test
    canvas.style.pointerEvents = 'none';
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this._gl = undefined;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this._initGL();
      this._dirty = true;
      this._render();
    });
    this.getPane()!.appendChild(canvas);

    this._initGL();
    this._hookEvents(map);
    if (this.options.leafletGeometry) this._updatePaths(true);
    else this._projectCircles();
    this._dirty = true;
    this._render();
  },

  onRemove: function (map) {
    this._unhookEvents(map);
    L.Util.cancelAnimFrame(this._frame as number);
    this._frame = undefined;
    this._container.remove();
    this._gl = undefined;
  },

  getContainer: function () {
    return this._container;
  },

  getEvents: function () {
    // the end of a zoom animation moves the map without a move event, so moveend draws too
    const geometry = this.options.leafletGeometry;
    const events: ReturnType<GLVectorLayer['getEvents']> = {
      move: this._render,
      // a pinch fires zoom alone: Leaflet's TouchZoom gives map._move to requestAnimationFrame, whose timestamp
      // lands in its supressEvent; other moves fire move after zoom, and draw once. Inline: the prototype keeps its keys
      zoom: function (this: GLVectorLayer, e: L.LeafletEvent & { pinch?: boolean }) {
        if (e.pinch) this._render();
      },
      moveend: geometry ? this._onMoveEnd : this._render,
      resize: this._render,
      viewreset: geometry ? this._onZoomEnd : this._projectCircles,
      zoomend: geometry ? this._onZoomEnd : this._projectCircles,
    };
    if (this._zoomAnimated) events.zoomanim = this._onAnimZoom;
    return events;
  },

  /**
   * Draws everything again, as GridLayer#redraw does for the tiled renderer
   *
   * @returns {IITC.map.GLVectorLayer} this
   */
  redraw: function () {
    this._dirty = true;
    this._schedule();
    return this;
  },

  // --- screen geometry of the paths, with leafletGeometry ---

  _onZoomEnd: function () {
    this._updatePaths(true);
  },

  _onMoveEnd: function () {
    this._updatePaths(false);
    this._render();
  },

  // the bounds paths are clipped to, as L.Renderer#_update sets them, then the paths projected and clipped again
  _updatePaths: function (project) {
    const map = this._map;
    if (!map) return;
    const p = this.options.padding;
    const size = map.getSize();
    const min = map.containerPointToLayerPoint(size.multiplyBy(-p)).round();
    this._bounds = new L.Bounds(min, min.add(size.multiplyBy(1 + p * 2)).round());
    for (const item of this._items.values()) {
      const layer = item.layer;
      if (!layer._map) continue;
      if (project) layer._project();
      layer._update();
    }
  },

  // --- for VectorIndex ---

  _invalidate: function () {
    this._dirty = true;
    this._schedule();
  },

  _schedule: function () {
    if (this._frame === undefined && this._map) {
      this._frame = L.Util.requestAnimFrame(() => {
        this._frame = undefined;
        this._render();
      });
    }
  },

  // --- WebGL ---

  _initGL: function () {
    const gl = this._container.getContext('webgl2', { antialias: true, premultipliedAlpha: true, alpha: true, depth: false, stencil: false });
    this._gl = gl || undefined;
    if (!gl) return;
    const quad = [-1, -1, 1, -1, -1, 1, 1, 1];
    const segment = [0, -1, 1, -1, 0, 1, 1, 1];
    this._programs = {
      fill: compile(gl, FILL_VS, FILL_FS),
      line: compile(gl, LINE_VS, LINE_FS),
      circle: compile(gl, CIRCLE_VS, CIRCLE_FS),
    };
    this._batches = {
      fill: createBatch(gl, null, [2, 4], false),
      outline: createBatch(gl, segment, [4, 4, 4, 4, 4], true),
      line: createBatch(gl, segment, [4, 4, 4, 4, 4], true),
      circle: createBatch(gl, quad, [2, 4, 4, 4], true),
    };
  },

  // --- geometry ---

  /**
   * Fills the buffers from the index, in drawing order, relative to the unit position of the view center
   *
   * @private
   */
  _build: function () {
    const start = performance.now();
    const kinds = this._kinds;
    const origin = this._unit(this._map!.getCenter());
    this._origin = origin;
    const ox = origin.x;
    const oy = origin.y;

    const items = [...this._items.values()].sort((a, b) => a.order - b.order);
    const fill = new Floats();
    const outline = new Floats();
    const line = new Floats();
    const circle = new Floats();

    // the segments of the rings of a line or polygon item, with the joints and the distance along each ring
    const addSegments = (out: Floats, item: IndexItem, closed: boolean) => {
      const options = item.layer.options;
      if (!options.stroke || !options.weight || !options.opacity) return;
      const [r, g, b, a] = parseColor(options.color);
      const alpha = a * options.opacity;
      const cap = CAPS[options.lineCap] ?? CAPS.round;
      const dash = dashOf(options._dashArray);
      for (const coords of item.rings) {
        // the points, without repeated ones
        const xs: number[] = [];
        const ys: number[] = [];
        for (let j = 0; j < coords.length; j += 2) {
          const x = coords[j];
          const y = coords[j + 1];
          if (xs.length && x === xs[xs.length - 1] && y === ys[ys.length - 1]) continue;
          xs.push(x);
          ys.push(y);
        }
        let n = xs.length;
        if (closed && n > 1 && xs[0] === xs[n - 1] && ys[0] === ys[n - 1]) n--;
        if (n < 2) continue;
        const segments = closed && n > 2 ? n : n - 1;
        const dirs = new Float64Array(segments * 2);
        const lens = new Float64Array(segments);
        for (let j = 0; j < segments; j++) {
          const k = (j + 1) % n;
          const dx = xs[k] - xs[j];
          const dy = ys[k] - ys[j];
          const len = Math.hypot(dx, dy);
          lens[j] = len;
          dirs[j * 2] = dx / len;
          dirs[j * 2 + 1] = dy / len;
        }
        const ring = segments === n;
        out.reserve(segments * LINE_FLOATS);
        const d = out.data;
        let distance = 0;
        for (let j = 0; j < segments; j++) {
          const k = (j + 1) % n;
          const prev = j > 0 ? j - 1 : ring ? segments - 1 : -1;
          const next = j < segments - 1 ? j + 1 : ring ? 0 : -1;
          const [n0x, n0y] = prev < 0 ? [0, 0] : bisector(dirs[prev * 2], dirs[prev * 2 + 1], dirs[j * 2], dirs[j * 2 + 1]);
          const [n1x, n1y] = next < 0 ? [0, 0] : bisector(dirs[j * 2], dirs[j * 2 + 1], dirs[next * 2], dirs[next * 2 + 1]);
          let i = out.length;
          d[i++] = xs[j] - ox;
          d[i++] = ys[j] - oy;
          d[i++] = xs[k] - ox;
          d[i++] = ys[k] - oy;
          d[i++] = options.weight;
          d[i++] = distance;
          d[i++] = cap;
          d[i++] = 0;
          d[i++] = r;
          d[i++] = g;
          d[i++] = b;
          d[i++] = alpha;
          d[i++] = n0x;
          d[i++] = n0y;
          d[i++] = n1x;
          d[i++] = n1y;
          d[i++] = dash ? dash[0] : 0;
          d[i++] = dash ? dash[1] : 0;
          d[i++] = dash ? dash[2] : 0;
          d[i++] = dash ? dash[3] : 0;
          out.length = i;
          distance += lens[j];
        }
      }
    };

    // the draw calls, in drawing order: runs of the same batch
    const commands: Command[] = [];
    const run = (name: BatchName, floats: Floats, per: number, add: () => void) => {
      const first = floats.length / per;
      add();
      const count = floats.length / per - first;
      if (!count) return;
      const last = commands[commands.length - 1];
      if (last && last.name === name && last.first + last.count === first) last.count += count;
      else commands.push({ name, first, count });
    };

    for (const item of items) {
      const options = item.layer.options;
      if (item.kind === kinds.circle) {
        run('circle', circle, CIRCLE_FLOATS, () => {
          const fillColor = parseColor(options.fillColor || options.color);
          const strokeColor = parseColor(options.color);
          const dash = options.stroke && options._dashArray && options._dashArray.length ? options._dashArray : undefined;
          circle.reserve(CIRCLE_FLOATS);
          const d = circle.data;
          let i = circle.length;
          d[i++] = item.x - ox;
          d[i++] = item.y - oy;
          // an L.Circle scales with the map: its radius in units, negative
          d[i++] = item.unitRadius ? -item.unitRadius : item.layer._radius;
          d[i++] = options.stroke ? options.weight || 0 : 0;
          d[i++] = dash ? dash[0] : 0;
          d[i++] = dash ? (dash.length > 1 ? dash[1] : dash[0]) : 0;
          const fa = options.fill ? fillColor[3] * options.fillOpacity : 0;
          d[i++] = fillColor[0];
          d[i++] = fillColor[1];
          d[i++] = fillColor[2];
          d[i++] = fa;
          const sa = options.stroke ? strokeColor[3] * options.opacity : 0;
          d[i++] = strokeColor[0];
          d[i++] = strokeColor[1];
          d[i++] = strokeColor[2];
          d[i++] = sa;
          circle.length = i;
        });
      } else if (item.kind === kinds.line) {
        run('line', line, LINE_FLOATS, () => addSegments(line, item, false));
      } else {
        if (options.fill && options.fillOpacity) {
          run('fill', fill, FILL_FLOATS, () => {
            const [r, g, b, a] = parseColor(options.fillColor || options.color);
            const alpha = a * options.fillOpacity;
            const triangles = trianglesOf(item);
            const flat = triangles.coords;
            fill.reserve(triangles.indices.length * FILL_FLOATS);
            const d = fill.data;
            let i = fill.length;
            for (const index of triangles.indices) {
              d[i++] = flat[index * 2] - ox;
              d[i++] = flat[index * 2 + 1] - oy;
              d[i++] = r;
              d[i++] = g;
              d[i++] = b;
              d[i++] = alpha;
            }
            fill.length = i;
          });
        }
        run('outline', outline, LINE_FLOATS, () => addSegments(outline, item, true));
      }
    }
    // fields, links and portals each in one draw call
    if (this.options.orderByKind) {
      const whole = (name: BatchName, floats: Floats, per: number) => ({ name, first: 0, count: floats.length / per });
      commands.length = 0;
      commands.push(
        whole('fill', fill, FILL_FLOATS),
        whole('outline', outline, LINE_FLOATS),
        whole('line', line, LINE_FLOATS),
        whole('circle', circle, CIRCLE_FLOATS)
      );
    }
    this._commands = commands.filter((command) => command.count);

    const gl = this._gl!;
    const upload = (batch: Batch, floats: Floats, per: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, floats.view(), gl.DYNAMIC_DRAW);
      batch.count = floats.length / per;
      gl.bindVertexArray(batch.vao);
      if (batch.at) batch.at(0);
      batch.based = 0;
      gl.bindVertexArray(null);
    };
    upload(this._batches.fill, fill, FILL_FLOATS);
    upload(this._batches.outline, outline, LINE_FLOATS);
    upload(this._batches.line, line, LINE_FLOATS);
    upload(this._batches.circle, circle, CIRCLE_FLOATS);
    this._built = { fill, outline, line, circle };

    this._dirty = false;
    this.stats.builds++;
    this.stats.buildMs += performance.now() - start;
  },

  // --- drawing ---

  /**
   * Where the canvas goes and how the buffers map into it, for the current view
   *
   * @private
   * @returns {{topLeft: L.Point, size: L.Point, scale: number, offset: L.Point}} the layer point of the canvas,
   *   its size in CSS pixels, the pixels per unit, and the canvas pixel of the origin of the buffers
   */
  _view: function () {
    const map = this._map!;
    const size = map.getSize();
    const pad = size.multiplyBy(this.options.padding).round();
    const topLeft = map.containerPointToLayerPoint([0, 0]).subtract(pad);
    const scale = this._crs.scale(map.getZoom());
    // the world pixel of the top left of the canvas
    const world = topLeft.add(map.getPixelOrigin());
    const origin = this._origin || { x: 0, y: 0 };
    const offset = L.point(origin.x * scale - world.x, origin.y * scale - world.y);
    return { topLeft, size: size.add(pad.multiplyBy(2)), scale, offset };
  },

  _render: function () {
    const map = this._map;
    const gl = this._gl;
    if (!map || !gl || map._animatingZoom) return;
    const start = performance.now();

    // an empty layer costs nothing to composite
    const empty = !this._items.size;
    if (empty !== this._empty) {
      this._empty = empty;
      this._container.style.display = empty ? 'none' : '';
    }
    if (empty) {
      if (this._dirty) this._build();
      return;
    }

    let view = this._view();
    if (!this._dirty && (Math.abs(view.offset.x) > MAX_ORIGIN_DISTANCE || Math.abs(view.offset.y) > MAX_ORIGIN_DISTANCE)) this._dirty = true;
    if (this._dirty) {
      this._build();
      view = this._view();
    }

    const canvas = this._container;
    const width = Math.round(view.size.x * this._ratio);
    const height = Math.round(view.size.y * this._ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${view.size.x}px`;
      canvas.style.height = `${view.size.y}px`;
    }
    L.DomUtil.setPosition(canvas, view.topLeft);
    this._drawCenter = map.getCenter();
    this._drawZoom = map.getZoom();

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const use = (name: ProgramName) => {
      const { program, uniforms } = this._programs[name];
      gl.useProgram(program);
      gl.uniform2f(uniforms.u_offset, view.offset.x, view.offset.y);
      gl.uniform1f(uniforms.u_scale, view.scale);
      gl.uniform2f(uniforms.u_size, view.size.x, view.size.y);
      if (uniforms.u_ratio) gl.uniform1f(uniforms.u_ratio, this._ratio);
    };
    const programs: Record<BatchName, ProgramName> = { fill: 'fill', outline: 'line', line: 'line', circle: 'circle' };
    let current: ProgramName | undefined;
    for (const { name, first, count } of this._commands) {
      if (programs[name] !== current) {
        current = programs[name];
        use(current);
      }
      const batch = this._batches[name];
      gl.bindVertexArray(batch.vao);
      if (name === 'fill') {
        gl.drawArrays(gl.TRIANGLES, first, count);
        continue;
      }
      if (batch.based !== first) {
        batch.at(first);
        batch.based = first;
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.bindVertexArray(null);

    this.stats.draws++;
    this.stats.drawMs += performance.now() - start;
  },

  // as L.Renderer#_updateTransform: the canvas follows a zoom animation as a scaled image, and is drawn at its end
  _onAnimZoom: function (e) {
    const map = this._map!;
    if (!this._drawCenter) return;
    const scale = map.getZoomScale(e.zoom, this._drawZoom!);
    const viewHalf = map.getSize().multiplyBy(0.5 + this.options.padding);
    const currentCenterPoint = map.project(this._drawCenter, e.zoom);
    const topLeftOffset = viewHalf.multiplyBy(-scale).add(currentCenterPoint).subtract(map._getNewPixelOrigin(e.center, e.zoom));
    L.DomUtil.setTransform(this._container, topLeftOffset, scale);
  },
} satisfies GLVectorLayerProps) as unknown as GLVectorLayerClass;
