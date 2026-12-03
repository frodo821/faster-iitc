/**
 * @file A Leaflet renderer that draws portals, links and fields into cached canvas tiles.
 *
 * The Leaflet canvas renderer draws every path again into one canvas larger than the view after each move or
 * zoom, and on mobile the GPU work of tens of thousands of paths stalls the frames for hundreds of milliseconds.
 * This layer keeps what it drew in tiles instead: a pan only draws the tiles that come into view, a change to an
 * entity only draws the tiles it touches, and the tiles are drawn a few per frame, nearest the center first.
 *
 * The paths stay ordinary Leaflet layers (`L.PortalMarker`, `L.GeodesicPolyline`, `L.GeodesicPolygon`) that
 * name this layer as their `renderer`, so plugins keep working with them as before. Their screen geometry
 * (`_parts`, `_rings`) is not kept up to date, except the `_point` of circle markers, which plugins read
 */

/** The style of a path, as L.Path keeps it: every option has its default from the prototype. */
export interface PathStyle {
  stroke: boolean;
  color: string;
  weight: number;
  opacity: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  dashArray: string | number[] | null;
  /** the dash array as numbers, set by the renderer (as L.Canvas#_updateDashArray) */
  _dashArray?: number[] | null;
  fill: boolean;
  fillColor: string | null;
  fillOpacity: number;
  fillRule: CanvasFillRule;
  interactive: boolean;
  radius?: number;
}

/** Latlngs of a polyline or polygon, of any nesting. */
export type LatLngTree = L.LatLng[] | LatLngTree[];

/** What the vector layers touch of the paths they draw: Leaflet internals of L.Path, L.Polyline, L.CircleMarker. */
export interface DrawnPath extends L.Evented {
  options: PathStyle;
  _map: VectorMap | null | undefined;
  _renderer?: unknown;
  _latlng: L.LatLng;
  _latlngs: LatLngTree;
  /** radius in meters, of an L.Circle */
  _mRadius?: number;
  /** radius in pixels */
  _radius: number;
  _point?: L.Point;
  _parts?: L.Point[][];
  _project(): void;
  _update(): void;
  _containsPoint(point: L.Point): boolean;
}

/**
 * A path in the spatial index, with its box in units (the projection with a scale of 1). The position and radii
 * are those of circle markers, the rings those of lines and polygons.
 */
export interface IndexItem {
  layer: DrawnPath;
  kind: number;
  order: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  lat: number;
  lng: number;
  x: number;
  y: number;
  radius: number | undefined;
  unitRadius: number;
  /** each ring as x and y in turn, in units */
  rings: Float64Array[];
  /** the triangles of a polygon, kept by IITC.map.GLVectorLayer */
  triangles?: { rings: Float64Array[]; coords: Float64Array; indices: number[] };
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** What the layers use of rbush (core/external/rbush.min.js). */
interface RBush<T> {
  insert(item: T): void;
  remove(item: T): void;
  search(box: Box): T[];
}

/** A CRS of a projection and a transformation, as Leaflet's own: the typings of Leaflet hide them. */
export interface ProjectedCRS extends L.CRS {
  projection: L.Projection;
  transformation: L.Transformation;
}

/** The map, with the Leaflet internals the vector layers touch. */
export interface VectorMap extends L.Map {
  _panes: Record<string, HTMLElement>;
  dragging: L.Handler & { moving(): boolean };
  _iitcVectorHub?: Hub;
  _animatingZoom?: boolean;
  _fadeAnimated?: boolean;
  _fireDOMEvent(e: Event, type: string, canvasTargets?: L.Evented[]): void;
  _findEventTargets(e: Event, type: string): L.Evented[];
  _draggableMoved(obj: L.Evented): boolean;
  _getNewPixelOrigin(center: L.LatLngExpression, zoom: number): L.Point;
  _createRenderer(options?: L.RendererOptions): unknown;
}

/** The event handler of the vector layers of a map. */
interface Hub {
  layers: VectorIndexLayer[];
  hovered: DrawnPath | undefined;
  lastHover: number;
  hitTest(e: MouseEvent): DrawnPath | undefined;
  uninstall(): void;
}

export interface VectorIndexOptions {
  pane: string;
  paneZIndex: number;
  hitTest: boolean;
  tolerance: number;
  hitPaths?: boolean;
  leafletGeometry?: boolean;
  orderByKind?: boolean;
}

/** A layer that includes IITC.map.VectorIndex, as its methods see it. */
export interface VectorIndexLayer {
  options: VectorIndexOptions;
  _map: VectorMap | undefined;
  _crs: ProjectedCRS;
  _items: Map<number, IndexItem>;
  _tree: RBush<IndexItem>;
  _front: number;
  _back: number;
  _bounds: L.Bounds;
  _reach: number;
  _hovered?: DrawnPath;
  _kinds: { polygon: number; line: number; circle: number };
  getPane(name?: string): HTMLElement | undefined;
  _invalidate(item: IndexItem): void;

  _initIndex(): void;
  _kindStep(): number;
  _projectCircles(): void;
  _initPath(layer: DrawnPath): void;
  _addPath(layer: DrawnPath): void;
  _removePath(layer: DrawnPath): void;
  _updatePath(layer: DrawnPath): void;
  _updateStyle(layer: DrawnPath): void;
  _bringToFront(layer: DrawnPath): void;
  _bringToBack(layer: DrawnPath): void;
  _updatePoly(): void;
  _updateCircle(): void;
  _unit(latlng: L.LatLng): L.Point;
  _index(layer: DrawnPath, item?: IndexItem): IndexItem;
  _extendReach(item: IndexItem): void;
  hitTest(e: MouseEvent): DrawnPath | undefined;
  _hookEvents(map: VectorMap): void;
  _unhookEvents(map: VectorMap): void;
  _paneZIndex(): number;
}

type VectorIndexMixin = Pick<
  VectorIndexLayer,
  | '_kinds'
  | '_initIndex'
  | '_kindStep'
  | '_projectCircles'
  | '_initPath'
  | '_addPath'
  | '_removePath'
  | '_updatePath'
  | '_updateStyle'
  | '_bringToFront'
  | '_bringToBack'
  | '_updatePoly'
  | '_updateCircle'
  | '_unit'
  | '_index'
  | '_extendReach'
  | 'hitTest'
  | '_hookEvents'
  | '_unhookEvents'
  | '_paneZIndex'
> &
  ThisType<VectorIndexLayer>;

interface VectorLayerOptions extends VectorIndexOptions {
  tileSize: number;
  updateWhenIdle: boolean;
  updateWhenZooming: boolean;
  updateInterval: number;
  keepBuffer: number;
  noWrap: boolean;
  prefetch: number;
  frameBudget: number;
  software: boolean;
}

/** What tells the grid layer a tile is ready, as L.GridLayer#_tileReady. */
type TileDone = (err: Error | null, tile: HTMLElement) => void;

/** A tile canvas, with its 2D context and the callback that tells the grid layer it is drawn. */
interface TileCanvas extends HTMLCanvasElement {
  _iitcCtx?: CanvasRenderingContext2D;
  _iitcDone?: TileDone;
}

interface GridTile {
  el: TileCanvas;
  coords: L.Coords;
}

/** A circle marker drawn once per style, in CSS pixels. */
interface Sprite {
  canvas: HTMLCanvasElement;
  half: number;
  size: number;
}

/** IITC.map.VectorLayer, as its methods see it. */
interface VectorLayer extends VectorIndexLayer {
  options: VectorLayerOptions;
  _queue: Set<string>;
  _ratio: number;
  _sprites: Map<string, Sprite>;
  stats: { tiles: number; items: number; ms: number };
  _frame: number | undefined;
  _tiles: Record<string, GridTile>;
  _tileZoom: number | undefined;
  getTileSize(): L.Point;
  _tileCoordsToKey(coords: L.Coords): string;

  initialize(options?: Partial<VectorLayerOptions>): void;
  onAdd(map: VectorMap): void;
  onRemove(map: VectorMap): void;
  getEvents(): Record<string, (this: VectorLayer, e: L.LeafletEvent) => void>;
  _getTiledPixelBounds(center: L.Point): L.Bounds;
  createTile(coords: L.Coords, done: TileDone): TileCanvas;
  _tileReady(coords: L.Coords, err: Error | null, tile: TileCanvas): void;
  _schedule(): void;
  _process(): void;
  _drawTile(tile: GridTile): void;
  _sprite(layer: DrawnPath, radius: number): Sprite;
  _tracePath(ctx: CanvasRenderingContext2D, item: IndexItem, scale: number, ox: number, oy: number, closed: boolean, clip: L.Bounds): void;
}

/** The members of L.GridLayer the layer calls as its super class: not all in the typings of Leaflet. */
interface GridLayerSuper {
  initialize(this: VectorLayer, options?: Partial<VectorLayerOptions>): void;
  onAdd(this: VectorLayer, map: VectorMap): void;
  onRemove(this: VectorLayer, map: VectorMap): void;
  getEvents(this: VectorLayer): Record<string, (this: VectorLayer, e: L.LeafletEvent) => void>;
  _getTiledPixelBounds(this: VectorLayer, center: L.Point): L.Bounds;
  _tileReady(this: VectorLayer, coords: L.Coords, err: Error | null, tile: TileCanvas): void;
}

type VectorLayerProps = Partial<VectorLayer> & { includes: VectorIndexMixin } & ThisType<VectorLayer>;

/** A vector layer class, as Leaflet makes them with `extend`. */
export interface VectorLayerClass<Layer, Options> {
  new (options?: Partial<Options>): Layer;
  prototype: Layer;
}

/** The renderers of the core entities, when the vector layers are on. */
interface Vectors {
  shapes: VectorIndexLayer;
  portals: VectorIndexLayer;
}

declare global {
  interface Window {
    /** rbush, of core/external/rbush.min.js, when the build includes it */
    rbush?: new <T>() => RBush<T>;
  }
  interface IITCMap {
    VectorIndex: VectorIndexMixin;
    VectorLayer: VectorLayerClass<VectorLayer, VectorLayerOptions>;
    /** the layers the core draws its entities with, unless the option to use them is off */
    vectors: Vectors | undefined;
    setupVectors(): Vectors | undefined;
  }
}

// draw order: fields below links below portals; within each kind, the order of addition or of bringToFront
const KIND_POLYGON = 0;
const KIND_LINE = 1;
const KIND_CIRCLE = 2;
const KIND_STEP = 2 ** 42;
const ORDER_MIDDLE = 2 ** 41;

// bounds no path intersects: Leaflet clips paths to the renderer bounds, which this layer does not need
const NOWHERE = L.bounds([-1e9, -1e9], [-1e9 + 1, -1e9 + 1]);

// pixel extent beyond which a shape is clipped to the tile before drawing, to keep canvas coordinates small
const CLIP_EXTENT = 1 << 14;

// DOM events on the map that may hit a portal drawn by this layer
const HIT_EVENTS = new Set(['click', 'preclick', 'dblclick', 'contextmenu', 'mousedown', 'mouseup']);

const kindOf = (layer: DrawnPath) => (layer instanceof L.CircleMarker ? KIND_CIRCLE : layer instanceof L.Polygon ? KIND_POLYGON : KIND_LINE);

// the flat rings of a polyline or polygon of any nesting
const collectRings = (latlngs: LatLngTree, rings: L.LatLng[][]): L.LatLng[][] => {
  if (!latlngs || !latlngs.length) return rings;
  if (L.LineUtil.isFlat(latlngs as L.LatLng[])) rings.push(latlngs as L.LatLng[]);
  else for (const nested of latlngs as LatLngTree[]) collectRings(nested, rings);
  return rings;
};

// lines with the same key look the same drawn as one path
const strokeKey = (o: PathStyle) =>
  `${o.color}|${o.weight}|${o.opacity}|${o.stroke}|${o.fill}|${o.fillColor}|${o.fillOpacity}|${o.lineCap}|${o.lineJoin}|${o.dashArray}`;

// circle markers with the same key look the same, and share one sprite
const circleKey = (layer: DrawnPath, radius: number) => {
  const o = layer.options;
  return `${radius}|${o.fill}|${o.fillColor}|${o.fillOpacity}|${o.stroke}|${o.color}|${o.weight}|${o.opacity}|${o.dashArray}|${o.lineCap}|${o.fillRule}`;
};

// sprites kept at most; highlighters with continuous colors could otherwise make one per portal
const MAX_SPRITES = 2048;

// as L.Canvas#_updateDashArray
const updateDashArray = (layer: DrawnPath) => {
  const options = layer.options;
  if (typeof options.dashArray === 'string') {
    const dashArray = options.dashArray.split(/[, ]+/).map(Number);
    if (dashArray.some(isNaN)) return;
    options._dashArray = dashArray;
  } else {
    options._dashArray = options.dashArray;
  }
};

// as L.Canvas#_fillStroke; with `styleOnly`, sets the stroke style without drawing
const fillStroke = (ctx: CanvasRenderingContext2D, options: PathStyle, styleOnly?: boolean) => {
  if (styleOnly) {
    ctx.setLineDash(options._dashArray || []);
    ctx.globalAlpha = options.opacity;
    ctx.lineWidth = options.weight;
    ctx.strokeStyle = options.color;
    ctx.lineCap = options.lineCap;
    ctx.lineJoin = options.lineJoin;
    return;
  }
  if (options.fill) {
    ctx.globalAlpha = options.fillOpacity;
    ctx.fillStyle = options.fillColor || options.color;
    ctx.fill(options.fillRule || 'evenodd');
  }
  if (options.stroke && options.weight !== 0) {
    ctx.setLineDash((options && options._dashArray) || []);
    ctx.globalAlpha = options.opacity;
    ctx.lineWidth = options.weight;
    ctx.strokeStyle = options.color;
    ctx.lineCap = options.lineCap;
    ctx.lineJoin = options.lineJoin;
    ctx.stroke();
  }
};

/**
 * What the vector layers share: they are the renderer of the paths that name them, keep the geometry of those
 * paths in a spatial index, and find the portal under a DOM event of the map. A layer that includes it calls
 * `_initIndex` when created, and implements `_invalidate(item)`, called when an item must be drawn again.
 *
 * @memberof IITC.map
 * @mixin VectorIndex
 */
IITC.map.VectorIndex = {
  // kinds of the items of the index, in drawing order
  _kinds: { polygon: KIND_POLYGON, line: KIND_LINE, circle: KIND_CIRCLE },

  _initIndex: function () {
    this._items = new Map();
    this._tree = new window.rbush!();
    this._front = 0;
    this._back = 0;
    // read by L.Polyline#_clipPoints and L.CircleMarker#_empty
    this._bounds = NOWHERE;
    // the farthest a drawing reaches out of the point or line it belongs to, in pixels
    this._reach = 4;
  },

  // the order step between kinds: the core layers draw all fields, then all links, then all portals; with the
  // `orderByKind` option off, paths are drawn in the order they are added or brought to front, as Leaflet does
  _kindStep: function () {
    return this.options.orderByKind === false ? 0 : KIND_STEP;
  },

  _projectCircles: function () {
    for (const item of this._items.values()) {
      if (item.kind === KIND_CIRCLE && item.layer._map) item.layer._project();
    }
  },

  // --- renderer interface, called by L.Path ---

  _initPath: function (layer) {
    updateDashArray(layer);
  },

  _addPath: function (layer) {
    this._invalidate(this._index(layer));
  },

  _removePath: function (layer) {
    const id = L.stamp(layer);
    const item = this._items.get(id);
    if (!item) return;
    this._tree.remove(item);
    this._items.delete(id);
    this._invalidate(item);
    if (this._hovered === layer) this._hovered = undefined;
  },

  // called by redraw, setLatLng(s) and setRadius; like the Leaflet renderers, projects circle markers again,
  // as plugins read their `_point`, and with the `leafletGeometry` option, all paths, clipped as Leaflet clips them
  _updatePath: function (layer) {
    const item = this._items.get(L.stamp(layer));
    if (!item) return;
    if (layer._map && this.options.leafletGeometry) {
      layer._project();
      layer._update();
    } else if (item.kind === KIND_CIRCLE && layer._map) {
      layer._project();
    }
    if (item.kind === KIND_CIRCLE && item.lat === layer._latlng.lat && item.lng === layer._latlng.lng && item.radius === layer._mRadius) {
      // the style or the radius changed
      this._extendReach(item);
      this._invalidate(item);
      return;
    }
    this._invalidate(item);
    this._tree.remove(item);
    this._index(layer, item);
    this._invalidate(item);
  },

  _updateStyle: function (layer) {
    updateDashArray(layer);
    const item = this._items.get(L.stamp(layer));
    if (!item) return;
    this._extendReach(item);
    this._invalidate(item);
  },

  _bringToFront: function (layer) {
    const item = this._items.get(L.stamp(layer));
    if (!item || item.order === item.kind * this._kindStep() + ORDER_MIDDLE + this._front) return;
    item.order = item.kind * this._kindStep() + ORDER_MIDDLE + ++this._front;
    this._invalidate(item);
  },

  _bringToBack: function (layer) {
    const item = this._items.get(L.stamp(layer));
    if (!item) return;
    item.order = item.kind * this._kindStep() + ORDER_MIDDLE - ++this._back;
    this._invalidate(item);
  },

  // drawing happens in tiles, not when Leaflet updates a path
  _updatePoly: function () {},
  _updateCircle: function () {},

  // --- index of the drawn shapes ---

  // position in the projection with a scale of 1: multiplied by `crs.scale(zoom)`, it is the pixel at that zoom
  _unit: function (latlng) {
    const point = this._crs.transformation.transform(this._crs.projection.project(latlng), 1);
    return point;
  },

  // records the geometry of a layer, in a new item or the given one, and puts the item in the spatial index
  _index: function (layer, item) {
    if (!this._crs) this._crs = (this._map || layer._map)!.options.crs as ProjectedCRS;
    const kind = kindOf(layer);
    if (!item) {
      // the other members come below, as of its kind
      item = { layer, kind, order: kind * this._kindStep() + ORDER_MIDDLE + ++this._front } as IndexItem;
      this._items.set(L.stamp(layer), item);
    }
    if (kind === KIND_CIRCLE) {
      const latlng = layer._latlng;
      const point = this._unit(latlng);
      item.lat = latlng.lat;
      item.lng = latlng.lng;
      item.x = point.x;
      item.y = point.y;
      // an L.Circle has a radius in meters: in units, it scales with the map
      item.radius = layer._mRadius;
      const map = this._map || layer._map;
      item.unitRadius = layer._mRadius !== undefined && layer._radius && map ? layer._radius / this._crs.scale(map.getZoom()) : 0;
      item.minX = point.x - item.unitRadius;
      item.maxX = point.x + item.unitRadius;
      item.minY = point.y - item.unitRadius;
      item.maxY = point.y + item.unitRadius;
    } else {
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      item.rings = collectRings(layer._latlngs, []).map((ring) => {
        const coords = new Float64Array(ring.length * 2);
        for (let i = 0; i < ring.length; i++) {
          const point = this._unit(ring[i]);
          coords[i * 2] = point.x;
          coords[i * 2 + 1] = point.y;
          if (point.x < minX) minX = point.x;
          if (point.x > maxX) maxX = point.x;
          if (point.y < minY) minY = point.y;
          if (point.y > maxY) maxY = point.y;
        }
        return coords;
      });
      if (minX > maxX) minX = maxX = minY = maxY = 0;
      Object.assign(item, { minX, minY, maxX, maxY });
    }
    this._extendReach(item);
    this._tree.insert(item);
    return item;
  },

  _extendReach: function (item) {
    const options = item.layer.options;
    const stroke = options.stroke ? (options.weight || 0) / 2 : 0;
    const radius = item.kind === KIND_CIRCLE && !item.unitRadius ? item.layer._radius || options.radius || 0 : 0;
    const reach = radius + stroke + 2;
    if (reach > this._reach) this._reach = reach;
  },

  // --- events ---

  /**
   * The topmost interactive path of this layer under a mouse or touch event, as the Leaflet canvas renderer finds
   * it: circle markers, and with the `hitPaths` option, lines and polygons too
   *
   * @param {Event} e - DOM event with client coordinates
   * @returns {L.Path|undefined}
   */
  hitTest: function (e) {
    const map = this._map;
    if (!map || e.clientX === undefined) return undefined;
    const layerPoint = map.mouseEventToLayerPoint(e);
    const unit = this._unit(map.layerPointToLatLng(layerPoint));
    const reach = (this._reach + 10 + (this.options.tolerance || 0)) / this._crs.scale(map.getZoom());
    const paths = this.options.hitPaths;
    let best;
    for (const item of this._tree.search({ minX: unit.x - reach, minY: unit.y - reach, maxX: unit.x + reach, maxY: unit.y + reach })) {
      const layer = item.layer;
      if (!layer.options.interactive || !layer._map) continue;
      if (item.kind === KIND_CIRCLE ? !layer._point : !paths || !layer._parts) continue;
      if ((!best || item.order > best.order) && layer._containsPoint(layerPoint)) best = item;
    }
    return best && best.layer;
  },

  // DOM events of the map reach a path of a vector layer under them, unless a DOM layer or a path of another
  // renderer took them. One handler serves all vector layers of the map: the layer of the topmost pane wins
  _hookEvents: function (map) {
    if (!this.options.hitTest) return;
    const hub = (map._iitcVectorHub ||= installHub(map));
    hub.layers.push(this);
  },

  _unhookEvents: function (map) {
    const hub = map._iitcVectorHub;
    if (!hub) return;
    hub.layers = hub.layers.filter((layer) => layer !== this);
    if (hub.hovered && hub.hovered._renderer === this) hub.hovered = undefined;
    if (!hub.layers.length) {
      hub.uninstall();
      map._iitcVectorHub = undefined;
    }
  },

  // z-index of the pane of the layer, for the order of the layers under an event
  _paneZIndex: function () {
    const pane = this.getPane && this.getPane();
    if (!pane) return 0;
    const inline = parseInt(pane.style.zIndex, 10);
    if (!isNaN(inline)) return inline;
    const panes = this._map!._panes;
    const name = Object.keys(panes).find((key) => panes[key] === pane);
    return (name && PANE_Z[name]) || 0;
  },
};

// z-index Leaflet gives its panes in its CSS
const PANE_Z: Record<string, number> = { tilePane: 200, overlayPane: 400, shadowPane: 500, markerPane: 600, tooltipPane: 650, popupPane: 700 };

/** What is touched of L.CanvasIconLayer (core/external/leaflet.canvas-markers.js). */
interface CanvasIconLayerInstance {
  _container?: HTMLElement;
  _initContainer(): void;
  _iitcPassesEvents?: boolean;
}
type CanvasIconLayerClass = (abstract new (...args: never[]) => L.Layer & CanvasIconLayerInstance) & { prototype: CanvasIconLayerInstance };

// A canvas icon layer (the ornaments) takes the DOM events over its whole canvas, which covers the view, and
// passes on only those on its icons: where it is the topmost canvas, a tap on a portal drawn by a vector layer
// never reaches the map. It hears the clicks and moves of the map too, so its canvas lets events through.
function passCanvasIconEvents(map: VectorMap) {
  const CanvasIconLayer = (L as unknown as { CanvasIconLayer?: CanvasIconLayerClass }).CanvasIconLayer;
  if (!CanvasIconLayer) return;
  const proto = CanvasIconLayer.prototype;
  if (!proto._iitcPassesEvents) {
    const initContainer = proto._initContainer;
    proto._initContainer = function (this: CanvasIconLayerInstance) {
      // eslint-disable-next-line prefer-rest-params -- passes on whatever Leaflet gives
      initContainer.apply(this, arguments as unknown as []);
      this._container!.style.pointerEvents = 'none';
    };
    proto._iitcPassesEvents = true;
  }
  map.eachLayer((layer) => {
    if (layer instanceof CanvasIconLayer && layer._container) layer._container.style.pointerEvents = 'none';
  });
}

// the event handler of the vector layers of a map
function installHub(map: VectorMap): Hub {
  // the functions come below
  const hub = { layers: [], hovered: undefined, lastHover: 0 } as unknown as Hub;
  passCanvasIconEvents(map);
  const fireDOMEvent = map._fireDOMEvent;

  // the topmost hit of the layers, the layers of higher panes first
  hub.hitTest = (e) => {
    const layers = hub.layers.filter((layer) => layer._map).sort((a, b) => b._paneZIndex() - a._paneZIndex());
    for (const layer of layers) {
      const hit = layer.hitTest(e);
      if (hit) return hit;
    }
    return undefined;
  };

  map._fireDOMEvent = function (this: VectorMap, e: Event, type: string, canvasTargets?: L.Evented[]) {
    if (!(canvasTargets && canvasTargets.length) && HIT_EVENTS.has(type)) {
      const targets = this._findEventTargets(e, type);
      if (!targets.some((target) => target !== this)) {
        const hit = hub.hitTest(e as MouseEvent);
        if (hit && !((type === 'click' || type === 'preclick') && this._draggableMoved(hit))) canvasTargets = [hit];
      }
    }
    return fireDOMEvent.call(this, e, type, canvasTargets);
  };

  const setHovered = (e: MouseEvent, layer: DrawnPath | undefined) => {
    if (layer === hub.hovered) return;
    if (hub.hovered) map._fireDOMEvent(e, 'mouseout', [hub.hovered]);
    hub.hovered = layer;
    if (layer) {
      L.DomUtil.addClass(map.getContainer(), 'leaflet-interactive');
      map._fireDOMEvent(e, 'mouseover', [layer]);
    } else {
      L.DomUtil.removeClass(map.getContainer(), 'leaflet-interactive');
    }
  };
  // hover, for the prefetch of portal details; throttled as in the Leaflet canvas renderer
  const onMouseMove = (e: MouseEvent) => {
    if (map.dragging.moving() || map._animatingZoom) return;
    const now = Date.now();
    if (now - hub.lastHover < 32) return;
    hub.lastHover = now;
    const overOther = map._findEventTargets(e, 'mousemove').some((target) => target !== map);
    setHovered(e, overOther ? undefined : hub.hitTest(e));
  };
  const onMouseOut = (e: MouseEvent) => {
    if (!map.getContainer().contains(e.relatedTarget as Node | null)) setHovered(e, undefined);
  };
  if (!L.Browser.mobile) {
    L.DomEvent.on(map.getContainer(), 'mousemove', onMouseMove as L.DomEvent.EventHandlerFn);
    L.DomEvent.on(map.getContainer(), 'mouseout', onMouseOut as L.DomEvent.EventHandlerFn);
  }

  hub.uninstall = () => {
    map._fireDOMEvent = fireDOMEvent;
    L.DomEvent.off(map.getContainer(), 'mousemove', onMouseMove as L.DomEvent.EventHandlerFn);
    L.DomEvent.off(map.getContainer(), 'mouseout', onMouseOut as L.DomEvent.EventHandlerFn);
  };
  return hub;
}

/**
 * Tiled canvas renderer for the portals, links and fields of IITC.
 *
 * It is a grid layer for the map, and a renderer for the paths whose `renderer` option names it.
 *
 * @memberof IITC.map
 * @class VectorLayer
 * @extends L.GridLayer
 */
IITC.map.VectorLayer = L.GridLayer.extend({
  includes: IITC.map.VectorIndex,

  options: {
    pane: 'iitcVectorPane',
    // z-index of the pane, created when missing
    paneZIndex: 390,
    // whether DOM events of the map reach the interactive circle markers of this layer
    hitTest: true,
    tileSize: 256,
    // draw tiles while the map is dragged, but not while a zoom animates
    updateWhenIdle: false,
    updateWhenZooming: false,
    updateInterval: 100,
    keepBuffer: 2,
    // the core places entities on the world copy nearest the view, so tile coordinates are never wrapped
    noWrap: true,
    // tiles drawn beyond the view, in tiles, so a pan finds them ready
    prefetch: 0.5,
    // time a frame may spend drawing tiles, in ms; at least one tile is drawn per frame
    frameBudget: 8,
    // draw on the CPU: GPU canvases make the browser wait on the GPU process for large drawings
    software: true,
    // added to the click tolerance of paths, as the option of the Leaflet renderers
    tolerance: 0,
  },

  initialize: function (options) {
    (L.GridLayer.prototype as unknown as GridLayerSuper).initialize.call(this, options);
    this._initIndex();
    // tiles to draw, by key
    this._queue = new Set();
    this._ratio = Math.min(window.devicePixelRatio || 1, 2);
    // circle markers drawn once per style, then copied into the tiles
    this._sprites = new Map();
    this.stats = { tiles: 0, items: 0, ms: 0 };
  },

  onAdd: function (map) {
    if (!map.getPane(this.options.pane)) map.createPane(this.options.pane).style.zIndex = String(this.options.paneZIndex);
    this._crs = map.options.crs as ProjectedCRS;
    (L.GridLayer.prototype as unknown as GridLayerSuper).onAdd.call(this, map);
    this._hookEvents(map);
  },

  onRemove: function (map) {
    this._unhookEvents(map);
    L.Util.cancelAnimFrame(this._frame as number);
    this._frame = undefined;
    this._queue.clear();
    (L.GridLayer.prototype as unknown as GridLayerSuper).onRemove.call(this, map);
  },

  // Leaflet renderers project all their paths again after a zoom or a view reset. This layer draws from the
  // coordinates of the paths, so only circle markers are projected, as plugins read their `_point`
  getEvents: function () {
    const events = (L.GridLayer.prototype as unknown as GridLayerSuper).getEvents.call(this);
    const resetView = events.viewreset;
    events.viewreset = function (e) {
      resetView.call(this, e);
      this._projectCircles();
    };
    events.zoomend = this._projectCircles;
    return events;
  },

  // pixel bounds of the tiles to load, the view grown by `prefetch` tiles on each side
  _getTiledPixelBounds: function (center) {
    const bounds = (L.GridLayer.prototype as unknown as GridLayerSuper)._getTiledPixelBounds.call(this, center);
    const pad = this.getTileSize().multiplyBy(this.options.prefetch);
    return L.bounds(bounds.min!.subtract(pad), bounds.max!.add(pad));
  },

  createTile: function (coords, done) {
    const tile: TileCanvas = document.createElement('canvas');
    const size = this.getTileSize();
    tile.width = Math.round(size.x * this._ratio);
    tile.height = Math.round(size.y * this._ratio);
    tile._iitcDone = done;
    this._queue.add(this._tileCoordsToKey(coords));
    this._schedule();
    return tile;
  },

  // tiles show at once when drawn: a fade would make the vectors blink after every pan
  _tileReady: function (coords, err, tile) {
    const map = this._map;
    if (!map) return;
    const fade = map._fadeAnimated;
    map._fadeAnimated = false;
    try {
      (L.GridLayer.prototype as unknown as GridLayerSuper)._tileReady.call(this, coords, err, tile);
    } finally {
      map._fadeAnimated = fade;
    }
  },

  _invalidate: function (item) {
    if (!this._map || this._tileZoom === undefined) return;
    const zoom = this._tileZoom;
    const scale = this._crs.scale(zoom);
    const size = this.getTileSize();
    const reach = this._reach;
    const x0 = Math.floor((item.minX * scale - reach) / size.x);
    const x1 = Math.floor((item.maxX * scale + reach) / size.x);
    const y0 = Math.floor((item.minY * scale - reach) / size.y);
    const y1 = Math.floor((item.maxY * scale + reach) / size.y);

    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 64) {
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const key = `${x}:${y}:${zoom}`;
          if (this._tiles[key]) this._queue.add(key);
        }
      }
    } else {
      for (const key in this._tiles) {
        const coords = this._tiles[key].coords;
        if (coords.z === zoom && coords.x >= x0 && coords.x <= x1 && coords.y >= y0 && coords.y <= y1) this._queue.add(key);
      }
    }
    this._schedule();
  },

  // --- drawing ---

  _schedule: function () {
    if (this._frame === undefined && this._map) this._frame = L.Util.requestAnimFrame(this._process, this);
  },

  // draws queued tiles until the frame budget is spent: tiles never drawn first, then the nearest the center
  _process: function () {
    this._frame = undefined;
    if (!this._map) return;
    const start = performance.now();
    const zoom = this._tileZoom;
    const center = this._map.project(this._map.getCenter(), zoom).unscaleBy(this.getTileSize());

    const jobs = [];
    for (const key of this._queue) {
      const tile = this._tiles[key];
      if (!tile || tile.coords.z !== zoom) {
        this._queue.delete(key);
        continue;
      }
      const dx = tile.coords.x + 0.5 - center.x;
      const dy = tile.coords.y + 0.5 - center.y;
      jobs.push({ key, tile, rank: (tile.el._iitcDone ? 0 : 1e6) + dx * dx + dy * dy });
    }
    jobs.sort((a, b) => a.rank - b.rank);

    for (const job of jobs) {
      this._queue.delete(job.key);
      this._drawTile(job.tile);
      const done = job.tile.el._iitcDone;
      if (done) {
        job.tile.el._iitcDone = undefined;
        done(null, job.tile.el);
      }
      if (performance.now() - start > this.options.frameBudget) break;
    }
    this.stats.ms += performance.now() - start;
    if (this._queue.size) this._schedule();
  },

  _drawTile: function (tile) {
    const canvas = tile.el;
    const coords = tile.coords;
    const ctx = (canvas._iitcCtx ||= canvas.getContext('2d', this.options.software ? { willReadFrequently: true } : undefined) as CanvasRenderingContext2D);
    const size = this.getTileSize();
    const scale = this._crs.scale(coords.z);
    const ox = coords.x * size.x;
    const oy = coords.y * size.y;
    const reach = this._reach;

    const items = this._tree.search({
      minX: (ox - reach) / scale,
      minY: (oy - reach) / scale,
      maxX: (ox + size.x + reach) / scale,
      maxY: (oy + size.y + reach) / scale,
    });
    items.sort((a, b) => a.order - b.order);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(this._ratio, 0, 0, this._ratio, 0, 0);

    // tile area grown by what drawings reach, in tile pixels, for shapes too large to draw unclipped
    const clip = L.bounds([-reach, -reach], [size.x + reach, size.y + reach]);

    let i = 0;
    for (; i < items.length && items[i].kind === KIND_POLYGON; i++) {
      // fields one by one: overlapping translucent fields darken each other
      ctx.beginPath();
      this._tracePath(ctx, items[i], scale, ox, oy, true, clip);
      fillStroke(ctx, items[i].layer.options);
    }

    // lines grouped by style, so the style is set once per group: opaque lines look the same in any order.
    // Each line keeps a path of its own, as one large path strokes slower
    const lines = new Map();
    for (; i < items.length && items[i].kind === KIND_LINE; i++) {
      const key = strokeKey(items[i].layer.options);
      const group = lines.get(key);
      if (group) group.push(items[i]);
      else lines.set(key, [items[i]]);
    }
    for (const group of lines.values()) {
      const options = group[0].layer.options;
      if (options.fill || !options.stroke) {
        for (const item of group) {
          ctx.beginPath();
          this._tracePath(ctx, item, scale, ox, oy, false, clip);
          fillStroke(ctx, options);
        }
        continue;
      }
      fillStroke(ctx, options, true);
      for (const item of group) {
        ctx.beginPath();
        this._tracePath(ctx, item, scale, ox, oy, false, clip);
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;
    for (; i < items.length; i++) {
      const item = items[i];
      const radius = Math.max(Math.round(item.layer._radius), 1);
      const sprite = this._sprite(item.layer, radius);
      const x = Math.round(item.x * scale) - ox;
      const y = Math.round(item.y * scale) - oy;
      ctx.drawImage(sprite.canvas, x - sprite.half, y - sprite.half, sprite.size, sprite.size);
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    // a software canvas records the drawing and rasterizes it when the frame is painted; reading a pixel
    // rasterizes it now, so the frame budget accounts for it and tiles do not pile up in one long paint
    if (this.options.software) ctx.getImageData(0, 0, 1, 1);

    this.stats.tiles++;
    this.stats.items += items.length;
  },

  // a circle marker of this style drawn once, centered on a whole pixel as Leaflet draws circles
  _sprite: function (layer, radius) {
    const key = circleKey(layer, radius);
    let sprite = this._sprites.get(key);
    if (sprite) return sprite;

    const options = layer.options;
    const ratio = this._ratio;
    const half = radius + Math.ceil(options.stroke ? options.weight || 0 : 0) + 1;
    const size = half * 2;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.ceil(size * ratio);
    const ctx = canvas.getContext('2d', this.options.software ? { willReadFrequently: true } : undefined) as CanvasRenderingContext2D;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, Math.PI * 2, false);
    fillStroke(ctx, options);

    if (this._sprites.size >= MAX_SPRITES) this._sprites.clear();
    sprite = { canvas, half, size: canvas.width / ratio };
    this._sprites.set(key, sprite);
    return sprite;
  },

  _tracePath: function (ctx, item, scale, ox, oy, closed, clip) {
    const large = (item.maxX - item.minX) * scale > CLIP_EXTENT || (item.maxY - item.minY) * scale > CLIP_EXTENT;
    for (const coords of item.rings) {
      const n = coords.length / 2;
      if (!large) {
        for (let j = 0; j < n; j++) {
          const x = Math.round(coords[j * 2] * scale) - ox;
          const y = Math.round(coords[j * 2 + 1] * scale) - oy;
          if (j) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        if (closed) ctx.closePath();
        continue;
      }
      const points = [];
      for (let j = 0; j < n; j++) points.push(L.point(coords[j * 2] * scale - ox, coords[j * 2 + 1] * scale - oy));
      if (closed) {
        const clipped = L.PolyUtil.clipPolygon(points, clip, true);
        if (!clipped.length) continue;
        clipped.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
      } else {
        for (let j = 0; j + 1 < n; j++) {
          const segment = L.LineUtil.clipSegment(points[j], points[j + 1], clip, j > 0, true);
          if (!segment) continue;
          ctx.moveTo(segment[0].x, segment[0].y);
          ctx.lineTo(segment[1].x, segment[1].y);
        }
      }
    }
  },
} satisfies VectorLayerProps);

/**
 * Creates the vector layers the core draws its entities with, unless the option to use them is off.
 *
 * Links and fields go below the overlays of plugins, portals above them, as in the one Leaflet canvas the core
 * drew in before: plugins drew there before the links of a refresh, and portals were brought to front after it
 *
 * @memberof IITC.map
 * @function setupVectors
 * @returns {{shapes: IITC.map.VectorLayer, portals: IITC.map.VectorLayer}|undefined}
 */
IITC.map.setupVectors = function () {
  if (!IITC.options.get('iitc.tiledVectors') || typeof window.rbush !== 'function') {
    IITC.map.vectors = undefined;
    return undefined;
  }
  const gl = IITC.options.get('iitc.glVectors') && IITC.map.GLVectorLayer?.isSupported();
  const Layer = gl ? IITC.map.GLVectorLayer : IITC.map.VectorLayer;
  IITC.map.vectors = {
    shapes: new Layer({ pane: 'iitcShapePane', paneZIndex: 390, hitTest: false }),
    portals: new Layer({ pane: 'iitcPortalPane', paneZIndex: 410 }),
  };
  // the paths of plugins (Player Tracker, Draw Tools, ...) go to GL layers too: the large Leaflet canvases cost
  // the most to composite while the map moves
  if (gl && window.map) IITC.map.GLVectorLayer.installForPlugins(window.map as VectorMap);
  // with WebGL, the text labels of plugins are drawn on the GPU too
  if (gl && IITC.map.GLLabelLayer && window.map) {
    IITC.map.GLLabelLayer.install();
    IITC.map.labels = new IITC.map.GLLabelLayer().addTo(window.map);
  }
  return IITC.map.vectors;
};
