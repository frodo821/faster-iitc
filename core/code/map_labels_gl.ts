/**
 * @file Text labels of plugins, drawn with WebGL instead of as DOM markers.
 *
 * Plugins such as Portal Names and Portal Levels show their labels as `L.Marker`s with an `L.DivIcon` of plain
 * text. Each time they update, hundreds of such elements are removed and added, and the browser paints and
 * rasterizes them all again: on mobile that takes over 100 ms of GPU time, and frames of a pan drop.
 *
 * This layer takes over the markers whose icon class is registered (see `classes`), that are not interactive
 * and show plain text: they stay `L.Marker`s for the plugins, but instead of an element, their text is drawn
 * once into a texture, with the font, color, alignment, padding, line clamp and text shadows of the icon class,
 * and placed by the GPU at each frame. Other markers keep their elements.
 *
 * What plugins see differently: `getElement()` of a taken marker returns nothing.
 */

import type { ProjectedCRS, VectorLayerClass, VectorMap } from './map_vectors';

interface TextShadow {
  color: string;
  x: number;
  y: number;
  blur: number;
}

/** The look of the labels of an icon class, read from its CSS. */
interface LabelStyle {
  font: string;
  fontSize: number;
  lineHeight: number;
  color: string;
  align: CanvasTextAlign;
  padding: { top: number; right: number; bottom: number; left: number };
  shadows: TextShadow[];
  clip: boolean;
  maxLines: number | undefined;
}

/** The image of a label: its canvas, the offset of its top left from the marker point, and its place in the atlas. */
interface LabelImage {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  slot: { x: number; y: number } | undefined;
  /** the atlas the image is uploaded to */
  atlas?: number;
}

interface Shelf {
  x: number;
  y: number;
  h: number;
}

/** A marker of a label, as the patched L.Marker sees it. */
interface LabelMarker {
  options: L.MarkerOptions & { icon: L.DivIcon };
  _map: L.Map | null | undefined;
  _iitcLabels?: GLLabelLayer;
  getLatLng(): L.LatLng;
  onAdd(map: L.Map): void;
  onRemove(map: L.Map): void;
  update(): LabelMarker;
  setIcon(icon: L.Icon | L.DivIcon): LabelMarker;
  _updateOpacity(): void;
}

/** What `install` touches of the prototype of L.Marker. */
interface MarkerProto {
  _iitcLabelsInstalled?: boolean;
  onAdd(this: LabelMarker, map: L.Map): void;
  onRemove(this: LabelMarker, map: L.Map): void;
  update(this: LabelMarker): LabelMarker;
  setIcon(this: LabelMarker, icon: L.Icon | L.DivIcon): LabelMarker;
  _updateOpacity(this: LabelMarker): void;
}

/** A label shown: its marker, and while drawn, its image and unit position. */
interface Label {
  marker: LabelMarker;
  image: LabelImage | undefined;
  unit: L.Point;
}

interface GLLabelLayerOptions {
  pane: string;
  paneZIndex: number;
  padding: number;
  maxRatio: number;
  imageBudget: number;
}

type UniformName = 'u_offset' | 'u_scale' | 'u_device' | 'u_ratio' | 'u_atlas';

/** IITC.map.GLLabelLayer, as its methods see it. */
interface GLLabelLayer {
  constructor: GLLabelLayerClass;
  options: GLLabelLayerOptions;
  _map: VectorMap | undefined;
  _crs: ProjectedCRS;
  _container: HTMLCanvasElement;
  _gl: WebGL2RenderingContext | undefined;
  _program: WebGLProgram;
  _uniforms: Record<UniformName, WebGLUniformLocation | null>;
  _vao: WebGLVertexArrayObject;
  _buffer: WebGLBuffer;
  _texture: WebGLTexture;
  _ratio: number;
  _labels: Map<number, Label>;
  _images: Map<string, LabelImage>;
  _styles: Map<string, LabelStyle>;
  _shelves: Shelf[];
  _atlasId: number;
  _scratch: HTMLCanvasElement | undefined;
  _drawn: Label[];
  _count: number;
  _origin: L.Point | undefined;
  _dirty: boolean;
  _frame: number | undefined;
  stats: { builds: number; buildMs: number; draws: number; drawMs: number; images: number; imageMs: number };
  getPane(name?: string): HTMLElement | undefined;
  addTo(map: L.Map | L.LayerGroup): GLLabelLayer;

  initialize(options?: Partial<GLLabelLayerOptions>): void;
  accepts(marker: LabelMarker): boolean;
  onAdd(map: VectorMap): void;
  onRemove(): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each handler takes its own event
  getEvents(): Record<string, (this: GLLabelLayer, e: any) => void>;
  addLabel(marker: LabelMarker): void;
  removeLabel(marker: LabelMarker): void;
  updateLabel(marker?: LabelMarker): void;
  _invalidate(): void;
  _hide(): void;
  _show(): void;
  _style(className: string): LabelStyle;
  _imageKey(options: L.DivIconOptions): { key: string; size: L.Point; anchor: L.Point };
  _cachedImage(icon: L.DivIcon): LabelImage | undefined;
  _image(icon: L.DivIcon): LabelImage;
  _allocate(w: number, h: number): { x: number; y: number } | undefined;
  _upload(image: LabelImage): boolean;
  _resetAtlas(): void;
  _initGL(): void;
  _build(): void;
  _render(): void;
}

interface GLLabelLayerStatics {
  layoutText: typeof layoutText;
  parseTextShadow: typeof parseTextShadow;
  textOf: typeof textOf;
  classes: Set<string>;
  install(): void;
}

type GLLabelLayerClass = VectorLayerClass<GLLabelLayer, GLLabelLayerOptions> & GLLabelLayerStatics;

type GLLabelLayerProps = Partial<Omit<GLLabelLayer, 'constructor'>> & {
  statics: GLLabelLayerStatics & ThisType<GLLabelLayerClass>;
} & ThisType<GLLabelLayer>;

declare global {
  interface IITCMap {
    GLLabelLayer: GLLabelLayerClass;
    /** the layer of the text labels of plugins, with WebGL vectors */
    labels: GLLabelLayer | undefined;
  }
}

// size of the texture the label images are packed into, in device pixels
const ATLAS_SIZE = 2048;

const CJK = /[⺀-鿿가-힯豈-﫿＀-￯]/;

/**
 * Lines of a text in a box of the given width, as a browser wraps it: at spaces, or between any characters of
 * CJK text; a word wider than the box overflows. With `maxLines`, the last line kept ends with an ellipsis.
 *
 * @memberof IITC.map.GLLabelLayer
 * @param {string} text
 * @param {number} width
 * @param {function(string): number} measure - Width of a text, in CSS pixels.
 * @param {number} [maxLines]
 * @returns {string[]}
 */
const layoutText = (text: string, width: number, measure: (text: string) => number, maxLines?: number): string[] => {
  const lines: string[] = [];
  let rest = String(text).replace(/\s+/g, ' ').trim();
  while (rest) {
    if (measure(rest) <= width) {
      lines.push(rest);
      break;
    }
    // the longest start that fits, at least one character
    let lo = 1;
    let hi = rest.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (measure(rest.slice(0, mid)) <= width) lo = mid;
      else hi = mid - 1;
    }
    let cut = lo;
    if (rest[cut] !== ' ' && !(CJK.test(rest[cut - 1]) || CJK.test(rest[cut]))) {
      const space = rest.lastIndexOf(' ', cut);
      if (space > 0) {
        cut = space;
      } else {
        // a word wider than the box: it overflows
        const next = rest.indexOf(' ', cut);
        cut = next < 0 ? rest.length : next;
      }
    }
    lines.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (maxLines && lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last && measure(`${last}…`) > width) last = last.slice(0, -1).trimEnd();
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
};

// splits a CSS list at the commas outside parentheses
const splitList = (value: string) => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++;
    else if (value[i] === ')') depth--;
    else if (value[i] === ',' && !depth) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
};

/**
 * The shadows of a `text-shadow` value, with lengths in CSS pixels
 *
 * @memberof IITC.map.GLLabelLayer
 * @param {string} value
 * @param {number} fontSize - For lengths in em.
 * @returns {{color: string, x: number, y: number, blur: number}[]}
 */
const parseTextShadow = (value: string, fontSize: number): TextShadow[] => {
  if (!value || value === 'none') return [];
  return splitList(value).map((shadow) => {
    const colorMatch = /(?:rgba?|hsla?)\([^)]*\)|#[0-9a-f]+|(?<![\w.-])[a-z]+(?![\w(])/i.exec(shadow);
    const color = colorMatch ? colorMatch[0] : 'black';
    const rest = colorMatch ? shadow.slice(0, colorMatch.index) + shadow.slice(colorMatch.index + color.length) : shadow;
    const lengths = (rest.match(/-?[\d.]+(px|em|rem)?/g) || []).map((length) => {
      const n = parseFloat(length);
      return /r?em$/.test(length) ? n * fontSize : n;
    });
    return { color, x: lengths[0] || 0, y: lengths[1] || 0, blur: lengths[2] || 0 };
  });
};

const readStyle = (className: string, pane: HTMLElement): LabelStyle => {
  const doc = pane.ownerDocument;
  const probe = doc.createElement('div');
  probe.className = `leaflet-marker-icon ${className}`;
  probe.style.visibility = 'hidden';
  pane.appendChild(probe);
  const cs = doc.defaultView!.getComputedStyle(probe);
  const fontSize = parseFloat(cs.fontSize) || 12;
  const lineHeight = parseFloat(cs.lineHeight) || fontSize * 1.2;
  const clamp = parseInt(cs.getPropertyValue('-webkit-line-clamp'), 10);
  const px = (v: string) => parseFloat(v) || 0;
  const style: LabelStyle = {
    font: `${cs.fontStyle || 'normal'} ${cs.fontWeight || 'normal'} ${fontSize}px ${cs.fontFamily || 'sans-serif'}`,
    fontSize,
    lineHeight,
    color: cs.color || 'black',
    align: cs.textAlign === 'center' || cs.textAlign === 'right' || cs.textAlign === 'end' ? cs.textAlign : 'left',
    padding: { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) },
    shadows: parseTextShadow(cs.textShadow, fontSize),
    clip: cs.overflow === 'hidden' || cs.overflowX === 'hidden',
    maxLines: clamp > 0 ? clamp : undefined,
  };
  probe.remove();
  return style;
};

// plain text of the html of a div icon, or undefined if it holds markup
const textOf = (html: unknown): string | undefined => {
  if (typeof html === 'number') return String(html);
  if (typeof html !== 'string' || html.includes('<')) return undefined;
  if (!html.includes('&')) return html;
  const decoder = document.createElement('textarea');
  decoder.innerHTML = html;
  return decoder.value;
};

const VS = `#version 300 es
uniform vec2 u_offset;
uniform float u_scale;
uniform vec2 u_device; // canvas size, in device pixels
uniform float u_ratio;
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec2 a_pos;
layout(location = 2) in vec4 a_rect; // offset of the image from the point, in CSS pixels; its size in device pixels
layout(location = 3) in vec4 a_uv;
out vec2 v_uv;
void main() {
  // markers stand on whole CSS pixels, and the image on whole device pixels, so the text stays sharp
  vec2 css = floor(a_pos * u_scale + u_offset + 0.5) + a_rect.xy;
  vec2 device = floor(css * u_ratio + 0.5) + a_corner * a_rect.zw;
  gl_Position = vec4(device.x / u_device.x * 2.0 - 1.0, 1.0 - device.y / u_device.y * 2.0, 0.0, 1.0);
  v_uv = mix(a_uv.xy, a_uv.zw, a_corner);
}`;

const FS = `#version 300 es
precision mediump float;
uniform sampler2D u_atlas;
in vec2 v_uv;
out vec4 color;
void main() {
  color = texture(u_atlas, v_uv);
}`;

const LABEL_FLOATS = 10; // x, y, offset x, offset y, width, height, u0, v0, u1, v1

/**
 * WebGL 2 layer for the text label markers of plugins.
 *
 * @memberof IITC.map
 * @class GLLabelLayer
 * @extends L.Layer
 */
IITC.map.GLLabelLayer = L.Layer.extend({
  options: {
    pane: 'iitcLabelPane',
    // below the marker pane (600), so icons of other markers stay above the labels
    paneZIndex: 599,
    padding: 0.1,
    maxRatio: 3,
    // time a frame may spend drawing new label images, in ms; at least one is drawn per frame
    imageBudget: 3,
  },

  statics: {
    layoutText,
    parseTextShadow,
    textOf,

    /**
     * Icon classes whose markers are drawn by the layer. Plugins may add theirs; the class must give the text
     * its whole look (no styles from the html), and its CSS must be in the page before the first marker shows.
     *
     * @type {Set<string>}
     */
    classes: new Set(['plugin-portal-names', 'plugin-portal-level-numbers']),

    /**
     * Makes `L.Marker` hand the markers this layer takes to `IITC.map.labels`, when that is set. Done once.
     */
    install: function () {
      const proto = L.Marker.prototype as unknown as MarkerProto;
      if (proto._iitcLabelsInstalled) return;
      proto._iitcLabelsInstalled = true;
      const { onAdd, onRemove, update, setIcon, _updateOpacity: updateOpacity } = proto;

      proto.onAdd = function (map) {
        const labels = IITC.map.labels;
        if (labels && labels._map === map && labels.accepts(this)) {
          this._iitcLabels = labels;
          labels.addLabel(this);
          return;
        }
        onAdd.call(this, map);
      };
      proto.onRemove = function (map) {
        if (this._iitcLabels) {
          this._iitcLabels.removeLabel(this);
          this._iitcLabels = undefined;
          return;
        }
        onRemove.call(this, map);
      };
      proto.update = function () {
        if (this._iitcLabels) {
          this._iitcLabels.updateLabel(this);
          return this;
        }
        return update.call(this);
      };
      proto.setIcon = function (icon) {
        if (this._iitcLabels && this._map) {
          // the new icon may show something else, or be one the layer does not take
          const map = this._map;
          this.onRemove(map);
          this.options.icon = icon;
          this.onAdd(map);
          return this;
        }
        return setIcon.call(this, icon);
      };
      proto._updateOpacity = function () {
        if (!this._iitcLabels) updateOpacity.call(this);
      };
    },
  },

  initialize: function (options) {
    L.setOptions(this, options);
    this._ratio = Math.min(window.devicePixelRatio || 1, this.options.maxRatio);
    // shown labels by marker id: the marker, its image, its unit position
    this._labels = new Map();
    // label images by class and text
    this._images = new Map();
    this._styles = new Map();
    this._dirty = true;
    this.stats = { builds: 0, buildMs: 0, draws: 0, drawMs: 0, images: 0, imageMs: 0 };
  },

  /**
   * @param {L.Marker} marker
   * @returns {boolean} Whether the layer draws the marker instead of its icon element
   */
  accepts: function (marker) {
    const options = marker.options;
    const icon = options.icon;
    if (options.interactive !== false || options.draggable || !(icon instanceof L.DivIcon)) return false;
    const className = icon.options.className;
    if (!className || !className.split(/\s+/).some((c) => this.constructor.classes.has(c))) return false;
    return textOf(icon.options.html) !== undefined && !icon.options.bgPos;
  },

  onAdd: function (map) {
    if (!map.getPane(this.options.pane)) map.createPane(this.options.pane).style.zIndex = String(this.options.paneZIndex);
    this._crs = map.options.crs as ProjectedCRS;
    const canvas = (this._container = document.createElement('canvas'));
    canvas.className = 'iitc-gl-labels';
    canvas.style.pointerEvents = 'none';
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this._gl = undefined;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this._initGL();
      this._render();
    });
    this.getPane()!.appendChild(canvas);
    this._initGL();
    this._render();
  },

  onRemove: function () {
    L.Util.cancelAnimFrame(this._frame as number);
    this._frame = undefined;
    this._container.remove();
    this._gl = undefined;
  },

  getEvents: function () {
    return {
      move: this._render,
      // a pinch fires zoom alone: Leaflet's TouchZoom gives map._move to requestAnimationFrame, whose timestamp
      // lands in its supressEvent; other moves fire move after zoom, and draw once. Inline: the prototype keeps its keys
      zoom: function (this: GLLabelLayer, e: L.LeafletEvent & { pinch?: boolean }) {
        if (e.pinch) this._render();
      },
      moveend: this._render,
      resize: this._render,
      // as icons of the class leaflet-zoom-hide, labels hide while a zoom animates
      zoomanim: this._hide,
      zoomend: this._show,
    };
  },

  // --- labels, from the patched L.Marker ---

  addLabel: function (marker) {
    // its image and position come when it is drawn
    this._labels.set(L.stamp(marker), { marker } as Label);
    this._invalidate();
  },

  removeLabel: function (marker) {
    if (this._labels.delete(L.stamp(marker))) this._invalidate();
  },

  updateLabel: function () {
    this._invalidate();
  },

  _invalidate: function () {
    this._dirty = true;
    if (this._frame === undefined && this._map) {
      this._frame = L.Util.requestAnimFrame(() => {
        this._frame = undefined;
        this._render();
      });
    }
  },

  _hide: function () {
    if (this._container) this._container.style.visibility = 'hidden';
  },

  _show: function () {
    if (this._container) this._container.style.visibility = '';
    this._render();
  },

  // --- images ---

  _style: function (className) {
    let style = this._styles.get(className);
    if (!style) {
      style = readStyle(className, (this._map!.getPane('markerPane') || this.getPane())!);
      this._styles.set(className, style);
    }
    return style;
  },

  /**
   * The image of a label, drawn on first use: a canvas of the padding box of the icon, grown by the reach of the
   * text shadows unless the class clips its overflow, with the offset of its top left from the marker point
   *
   * @private
   */
  _imageKey: function (options) {
    const size = L.point(options.iconSize || [12, 12]);
    const anchor = options.iconAnchor ? L.point(options.iconAnchor) : size.divideBy(2).round();
    return { key: `${options.className}\n${size.x},${size.y},${anchor.x},${anchor.y}\n${textOf(options.html)}`, size, anchor };
  },

  // the image of a label if it is drawn already
  _cachedImage: function (icon) {
    return this._images.get(this._imageKey(icon.options).key);
  },

  _image: function (icon) {
    const options = icon.options;
    const text = textOf(options.html) as string;
    const { key, size, anchor } = this._imageKey(options);
    let image = this._images.get(key);
    if (image) return image;

    const start = performance.now();
    const style = this._style(options.className as string);
    const ratio = this._ratio;
    const pad = style.padding;
    const boxW = size.x + pad.left + pad.right;
    const boxH = size.y + pad.top + pad.bottom;
    const margin = style.clip ? 0 : Math.ceil(Math.max(0, ...style.shadows.map((s) => s.blur * 1.5 + Math.max(Math.abs(s.x), Math.abs(s.y)))));
    const width = boxW + margin * 2;
    const height = boxH + margin * 2;

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    const ctx = canvas.getContext('2d');
    if (ctx && ctx.measureText) {
      ctx.scale(ratio, ratio);
      ctx.translate(margin, margin);
      if (style.clip) {
        ctx.beginPath();
        ctx.rect(0, 0, boxW, boxH);
        ctx.clip();
      }
      ctx.font = style.font;
      ctx.textAlign = style.align;
      ctx.textBaseline = 'middle';
      const lines = layoutText(text, size.x, (t) => ctx.measureText(t).width, style.maxLines);
      const x = pad.left + (style.align === 'center' ? size.x / 2 : style.align === 'left' ? 0 : size.x);
      const y = (i: number) => pad.top + style.lineHeight * (i + 0.5);
      // CSS paints the shadows from the last to the first, below the text: each is the text in the shadow color,
      // drawn apart and blurred into the image (a blur radius of a text shadow is twice the deviation of the blur)
      const layer = (this._scratch ||= document.createElement('canvas'));
      layer.width = canvas.width;
      layer.height = canvas.height;
      const lctx = layer.getContext('2d') as CanvasRenderingContext2D;
      for (const shadow of [...style.shadows].reverse()) {
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.clearRect(0, 0, layer.width, layer.height);
        lctx.setTransform(ratio, 0, 0, ratio, (margin + shadow.x) * ratio, (margin + shadow.y) * ratio);
        lctx.font = style.font;
        lctx.textAlign = style.align;
        lctx.textBaseline = 'middle';
        lctx.fillStyle = shadow.color;
        lines.forEach((line, i) => lctx.fillText(line, x, y(i)));
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (shadow.blur > 0) ctx.filter = `blur(${(shadow.blur / 2) * ratio}px)`;
        ctx.drawImage(layer, 0, 0);
        ctx.restore();
      }
      ctx.fillStyle = style.color;
      lines.forEach((line, i) => ctx.fillText(line, x, y(i)));
    }

    image = { canvas, x: -anchor.x - margin || 0, y: -anchor.y - margin || 0, slot: undefined } as LabelImage;
    this._images.set(key, image);
    this.stats.images++;
    this.stats.imageMs += performance.now() - start;
    return image;
  },

  // a place in the atlas for an image, packed in shelves; undefined when the atlas is full
  _allocate: function (w, h) {
    const shelves = this._shelves;
    for (const shelf of shelves) {
      if (h <= shelf.h && shelf.x + w <= ATLAS_SIZE) {
        const slot = { x: shelf.x, y: shelf.y };
        shelf.x += w + 1;
        return slot;
      }
    }
    const y = shelves.length ? shelves[shelves.length - 1].y + shelves[shelves.length - 1].h + 1 : 0;
    if (y + h > ATLAS_SIZE || w > ATLAS_SIZE) return undefined;
    shelves.push({ y, h, x: w + 1 });
    return { x: 0, y };
  },

  _upload: function (image) {
    const gl = this._gl!;
    let slot = this._allocate(image.canvas.width, image.canvas.height);
    if (!slot) {
      // full: start again, with the images of the labels shown now
      this._resetAtlas();
      slot = this._allocate(image.canvas.width, image.canvas.height);
      if (!slot) return false;
    }
    gl.bindTexture(gl.TEXTURE_2D, this._texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, slot.x, slot.y, gl.RGBA, gl.UNSIGNED_BYTE, image.canvas);
    image.slot = slot;
    image.atlas = this._atlasId;
    return true;
  },

  _resetAtlas: function () {
    this._shelves = [];
    this._atlasId = (this._atlasId || 0) + 1;
    // images of labels no longer shown are dropped; the others are uploaded again as they are drawn
    const shown = new Set<LabelImage>();
    for (const label of this._labels.values()) if (label.image) shown.add(label.image);
    for (const [key, image] of this._images) if (!shown.has(image)) this._images.delete(key);
  },

  // --- WebGL ---

  _initGL: function () {
    const gl = this._container.getContext('webgl2', { antialias: false, premultipliedAlpha: true, alpha: true, depth: false, stencil: false });
    this._gl = gl || undefined;
    if (!gl) return;
    const program = gl.createProgram() as WebGLProgram;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, FS],
    ] as Array<[number, string]>) {
      const shader = gl.createShader(type) as WebGLShader;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`GLLabelLayer shader: ${gl.getShaderInfoLog(shader)}`);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`GLLabelLayer program: ${gl.getProgramInfoLog(program)}`);
    this._program = program;
    this._uniforms = {} as GLLabelLayer['_uniforms'];
    for (const name of ['u_offset', 'u_scale', 'u_device', 'u_ratio', 'u_atlas'] as UniformName[]) this._uniforms[name] = gl.getUniformLocation(program, name);

    this._vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this._vao);
    const corners = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this._buffer = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
    const stride = LABEL_FLOATS * 4;
    [
      [1, 2, 0],
      [2, 4, 2],
      [3, 4, 6],
    ].forEach(([location, size, offset]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
      gl.vertexAttribDivisor(location, 1);
    });
    gl.bindVertexArray(null);

    this._texture = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, this._texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, ATLAS_SIZE, ATLAS_SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    // a new context has an empty atlas
    this._shelves = [];
    this._atlasId = (this._atlasId || 0) + 1;
    this._dirty = true;
  },

  // fills the instance buffer, around the unit position of the view center
  _build: function () {
    const start = performance.now();
    const map = this._map!;
    const crs = this._crs;
    const unit = (latlng: L.LatLng) => crs.transformation.transform(crs.projection.project(latlng), 1);
    const origin = unit(map.getCenter());
    this._origin = origin;

    // as markers, lower labels are drawn above higher ones
    const labels = [...this._labels.values()];
    // new images are drawn for a few milliseconds a frame, nearest the view center first; the labels without
    // an image yet show in the next frames
    const center = unit(map.getCenter());
    const distance = (label: Label) => Math.abs(label.unit.x - center.x) + Math.abs(label.unit.y - center.y);
    for (const label of labels) label.unit = unit(label.marker.getLatLng());
    labels.sort((a, b) => distance(a) - distance(b));
    let pending = false;
    let drawn = 0;
    for (const label of labels) {
      const icon = label.marker.options.icon;
      label.image = this._cachedImage(icon);
      if (label.image) continue;
      if (!drawn || performance.now() - start < this.options.imageBudget) {
        label.image = this._image(icon);
        drawn++;
      } else {
        pending = true;
      }
    }
    labels.sort((a, b) => a.unit.y - b.unit.y);
    this._drawn = labels;

    // images not in the current atlas are uploaded; if that fills it, all are uploaded again
    let pass = 0;
    while (pass++ < 2) {
      const atlas = this._atlasId;
      for (const label of labels) {
        if (label.image && label.image.atlas !== this._atlasId) this._upload(label.image);
      }
      if (atlas === this._atlasId) break;
    }

    const data = new Float32Array(labels.length * LABEL_FLOATS);
    let i = 0;
    let count = 0;
    for (const label of labels) {
      const image = label.image;
      if (!image || !image.slot || image.atlas !== this._atlasId) continue;
      const { canvas, slot } = image;
      data[i++] = label.unit.x - origin.x;
      data[i++] = label.unit.y - origin.y;
      data[i++] = image.x;
      data[i++] = image.y;
      data[i++] = canvas.width;
      data[i++] = canvas.height;
      data[i++] = slot.x / ATLAS_SIZE;
      data[i++] = slot.y / ATLAS_SIZE;
      data[i++] = (slot.x + canvas.width) / ATLAS_SIZE;
      data[i++] = (slot.y + canvas.height) / ATLAS_SIZE;
      count++;
    }
    const gl = this._gl!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, i), gl.DYNAMIC_DRAW);
    this._count = count;
    this._dirty = false;
    if (pending) this._invalidate();
    this.stats.builds++;
    this.stats.buildMs += performance.now() - start;
  },

  _render: function () {
    const map = this._map;
    const gl = this._gl;
    if (!map || !gl || map._animatingZoom) return;
    const start = performance.now();
    if (this._dirty) this._build();

    const size = map.getSize();
    const pad = size.multiplyBy(this.options.padding).round();
    const topLeft = map.containerPointToLayerPoint([0, 0]).subtract(pad);
    const css = size.add(pad.multiplyBy(2));
    const canvas = this._container;
    const width = Math.round(css.x * this._ratio);
    const height = Math.round(css.y * this._ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${css.x}px`;
      canvas.style.height = `${css.y}px`;
    }
    L.DomUtil.setPosition(canvas, topLeft);

    const scale = this._crs.scale(map.getZoom());
    const world = topLeft.add(map.getPixelOrigin());
    let origin = this._origin || { x: 0, y: 0 };
    // far from the origin of the buffer, float32 positions lose precision: build it again around the view
    if (Math.abs(origin.x * scale - world.x) > 1 << 15 || Math.abs(origin.y * scale - world.y) > 1 << 15) {
      this._build();
      origin = this._origin!;
    }

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this._count) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this._program);
      const u = this._uniforms;
      gl.uniform2f(u.u_offset, origin.x * scale - world.x, origin.y * scale - world.y);
      gl.uniform1f(u.u_scale, scale);
      gl.uniform2f(u.u_device, width, height);
      gl.uniform1f(u.u_ratio, this._ratio);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this._texture);
      gl.uniform1i(u.u_atlas, 0);
      gl.bindVertexArray(this._vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this._count);
      gl.bindVertexArray(null);
    }
    this.stats.draws++;
    this.stats.drawMs += performance.now() - start;
  },
} satisfies GLLabelLayerProps) as unknown as GLLabelLayerClass;
