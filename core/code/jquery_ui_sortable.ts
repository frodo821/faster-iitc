/**
 * @file `$(list).sortable(…)` of jQuery UI, made on top of SortableJS, so plugins written for jQuery UI keep their
 * sorting without it, and the sorting works with touch. New code uses `Sortable` itself
 *
 * What is kept:
 *
 * - options `axis`, `cancel`, `connectWith`, `delay`, `disabled`, `distance`, `handle`, `items`, `opacity`,
 *   `placeholder` (a class name), `scroll`, `scrollSensitivity`, `scrollSpeed`; others are kept as values and do
 *   nothing
 * - events `create`, `activate`, `start`, `change`, `beforeStop`, `update`, `remove`, `receive`, `deactivate`, `stop`,
 *   as callbacks and as `sort…` jQuery events; `ui` has `item`, `helper`, `placeholder` and `sender`
 * - methods `destroy`, `disable`, `enable`, `instance`, `option`, `refresh`, `refreshPositions`, `toArray`, `widget`
 * - the instance in `.data('ui-sortable')` and the classes `ui-sortable`, `ui-sortable-handle`, `ui-sortable-helper`
 *
 * What differs:
 *
 * - the dragged item itself marks the place it will drop at: it gets the `placeholder` classes and its content is
 *   hidden, or it is hidden without them; `ui.placeholder` is an element outside the page, so changing it changes
 *   nothing, and the helper is always a copy of the item, as with `helper: 'clone'`
 * - `axis` keeps the helper on its line, but the place to drop at is found under the pointer, so it stays while the
 *   pointer is beside the list
 * - `items` are children of the list; `items`, `handle` and `cancel` are selectors that the browser understands
 * - events `sort`, `over` and `out`, methods `cancel` and `serialize`, and the `connected` option of `toArray` are not
 *   there, and a callback that returns false cancels nothing
 * - on touch screens an item is dragged after a press of 200 ms, unless `delay` is given, so the list still scrolls
 */

/** Options of the sortable widget of jQuery UI. */
export interface SortableUiOptions {
  axis?: 'x' | 'y' | false;
  cancel?: string | false;
  connectWith?: string | false;
  delay?: number;
  disabled?: boolean;
  distance?: number;
  handle?: string | false;
  items?: string;
  opacity?: number | string | false;
  placeholder?: string | false;
  scroll?: boolean;
  scrollSensitivity?: number;
  scrollSpeed?: number;
  create?: SortableUiCallback;
  activate?: SortableUiCallback;
  start?: SortableUiCallback;
  change?: SortableUiCallback;
  beforeStop?: SortableUiCallback;
  update?: SortableUiCallback;
  remove?: SortableUiCallback;
  receive?: SortableUiCallback;
  deactivate?: SortableUiCallback;
  stop?: SortableUiCallback;
  /** Options of jQuery UI that are kept, and do nothing. */
  [option: string]: unknown;
}

/** The `ui` argument of the callbacks of jQuery UI. */
export interface SortableUi {
  item?: JQuery;
  helper?: JQuery | null;
  placeholder?: JQuery;
  sender?: JQuery | null;
}

export type SortableUiCallback = (this: HTMLElement, event: JQuery.Event, ui: SortableUi) => void;

declare global {
  interface JQuery {
    /** Makes the lists sortable, as jQuery UI does, or calls a method of their sorting. New code uses `Sortable`. */
    sortable(options?: SortableUiOptions): this;
    sortable(method: string, ...args: unknown[]): unknown;
  }
}

const DATA_KEY = 'ui-sortable';
const GROUP = 'jquery-ui-sortable';

// how long an item is pressed on a touch screen before it can be dragged
const TOUCH_DELAY = 200;

const DEFAULTS: SortableUiOptions = {
  appendTo: 'parent',
  axis: false,
  cancel: 'input, textarea, button, select, option',
  connectWith: false,
  containment: false,
  cursor: 'auto',
  cursorAt: false,
  delay: 0,
  disabled: false,
  distance: 1,
  dropOnEmpty: true,
  forceHelperSize: false,
  forcePlaceholderSize: false,
  grid: false,
  handle: false,
  helper: 'original',
  items: '> *',
  opacity: false,
  placeholder: false,
  revert: false,
  scope: 'default',
  scroll: true,
  scrollSensitivity: 20,
  scrollSpeed: 20,
  tolerance: 'intersect',
  zIndex: 1000,
};

// the click of a drop, or the start of the next click
const CLICK_ENDS = ['click', 'pointerdown', 'mousedown', 'touchstart', 'keydown'];

const METHODS = ['destroy', 'disable', 'enable', 'option', 'refresh', 'refreshPositions', 'toArray', 'widget'] as const;
type Method = (typeof METHODS)[number];

// jQuery removes the handlers of an element it cleans up: the list was taken off the page unless it is still there
// once the call that removed it is over
$.event.special.iitcsortableremove = {
  remove(this: HTMLElement, handleObj: { handler: (el: HTMLElement) => void }) {
    queueMicrotask(() => {
      if (!this.isConnected) handleObj.handler(this);
    });
  },
} as JQuery.SpecialEventHook<HTMLElement, unknown>;

const instanceOf = (el: Element | null | undefined): JQuerySortable | undefined => (el ? ($.data(el, DATA_KEY) as JQuerySortable | undefined) : undefined);

// as in jQuery UI, the click of the mouse let go over the dropped item does not reach it. Firefox sends that click
// after a timeout set at the drop has run, and Chrome sends none once the item has moved, so the guard stays until
// the next click, press or key
function guardClick(item: HTMLElement) {
  const guard = (event: Event) => {
    if (event.type === 'click' && item.contains(event.target as Node)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    for (const type of CLICK_ENDS) document.removeEventListener(type, guard, true);
  };
  for (const type of CLICK_ENDS) document.addEventListener(type, guard, true);
}

// the events SortableJS moves its helper on
const MOVES = ['pointermove', 'mousemove', 'touchmove'];

const backgroundColor = (el: Element) => el.ownerDocument.defaultView!.getComputedStyle(el).backgroundColor;
const isClear = (color: string) => !color || color === 'transparent' || /^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(color);

function backgroundOf(el: Element | null) {
  // up to the root element: the document has no computed style
  for (let node: Node | null = el; node?.ownerDocument; node = node.parentNode) {
    const color = backgroundColor(node as Element);
    if (!isClear(color)) return color;
  }
  return '';
}

// the drag that goes on in any list: SortableJS knows the list once the drag starts, and the item before that
const dragOwner = () => Sortable.active ?? (Sortable.dragged?.parentNode ? Sortable.get(Sortable.dragged.parentNode as HTMLElement) : undefined);

// an error thrown to SortableJS would leave its drag unfinished, and no list on the page could be dragged again
const guarded = (callback: (evt: SortableEvent) => void) => (evt: SortableEvent) => {
  try {
    callback(evt);
  } catch (error) {
    log.error(error);
  }
};

type StyleName = 'color' | 'visibility';

class JQuerySortable {
  el: HTMLElement;
  $el: JQuery;
  options: SortableUiOptions;
  sortable: Sortable;
  guessDirection: SortableOptions['direction'];
  handles!: JQuery;
  helper?: JQuery;
  placeholder?: JQuery;
  item?: HTMLElement;
  addedClasses: string[] = [];
  hidden: [HTMLElement, StyleName, string][] = [];
  onMove?: (event: Event) => void;
  over?: HTMLElement;
  destroyed = false;

  constructor(el: HTMLElement, options?: SortableUiOptions) {
    this.el = el;
    this.$el = $(el);
    this.options = { ...DEFAULTS, ...options };
    // as in jQuery UI, the methods can be called from the create callback
    $.data(el, DATA_KEY, this);
    this.sortable = new Sortable(el, {
      forceFallback: true,
      fallbackClass: 'ui-sortable-helper',
      animation: 100,
      // given once, as SortableJS knows the lists of a drag by this object: a list given a new one during the drag
      // counts as another list
      group: {
        name: GROUP,
        // jQuery UI hands items over only to the lists that connectWith points to
        pull: (to) => Boolean(this.options.connectWith) && $(to.el).is(this.options.connectWith as string),
      },
      onStart: guarded((evt) => this.start(evt)),
      // SortableJS calls it on the list under the pointer, and the list the item came from tells about the change
      onChange: guarded((evt) => instanceOf(evt.from)?.change(evt)),
      onEnd: guarded((evt) => this.stop(evt)),
    });
    // how SortableJS guesses the direction of the list, for a list without axis
    this.guessDirection = this.sortable.options.direction;
    this.applyOptions();
    // a copy of the list made by clone(true) has the same handler
    this.$el.addClass('ui-sortable').on('iitcsortableremove', (removed: unknown) => removed === this.el && this.destroy());
    this.markHandles();
    this.trigger('create', null, {});
  }

  applyOptions() {
    const { options } = this;
    const sortableOptions: SortableOptions = {
      draggable: options.items,
      handle: options.handle || null,
      filter: options.cancel || null,
      preventOnFilter: false,
      disabled: Boolean(options.disabled),
      fallbackTolerance: options.distance,
      delay: options.delay || TOUCH_DELAY,
      delayOnTouchOnly: !options.delay,
      scroll: options.scroll,
      scrollSensitivity: options.scrollSensitivity,
      scrollSpeed: options.scrollSpeed,
      direction: options.axis ? ({ x: 'horizontal', y: 'vertical' } as const)[options.axis] : this.guessDirection,
    };
    for (const [name, value] of Object.entries(sortableOptions) as [keyof SortableOptions, never][]) this.sortable.option(name, value);
  }

  items() {
    return this.$el.find(this.options.items!).not('.ui-sortable-helper');
  }

  markHandles() {
    this.$el.find('.ui-sortable-handle').removeClass('ui-sortable-handle');
    const items = this.items();
    this.handles = (this.options.handle ? items.find(this.options.handle) : items).addClass('ui-sortable-handle');
  }

  // the lists that take part in a drag from this one, in the order jQuery UI tells them: the connected lists that
  // are not disabled, then this one
  connected() {
    const lists = this.options.connectWith ? $(this.options.connectWith).not(this.el).toArray() : [];
    return [...lists.map(instanceOf).filter((list): list is JQuerySortable => !!list && !list.options.disabled), this];
  }

  ui(item: HTMLElement, sender?: HTMLElement): SortableUi {
    return {
      item: $(item),
      helper: this.helper ?? null,
      placeholder: this.placeholder ?? $(),
      sender: sender ? $(sender) : null,
    };
  }

  trigger(type: string, originalEvent: Event | null | undefined, ui: SortableUi) {
    const event = $.Event('sort' + type.toLowerCase(), { originalEvent });
    this.$el.trigger(event, [ui]);
    const callback = this.options[type];
    if (typeof callback === 'function') (callback as SortableUiCallback).call(this.el, event, ui);
  }

  start(evt: SortableEvent) {
    const { item } = evt;
    const ghost = Sortable.ghost!;
    // the helper is a copy of the item, which must not be found by its id
    ghost.removeAttribute('id');
    this.helper = $(ghost);
    // it floats over the other items, so it is seen on the background of the list unless a plugin gives it one
    if (isClear(backgroundColor(ghost))) ghost.style.backgroundColor = backgroundOf(item.parentNode as Element);
    ghost.style.opacity = this.options.opacity ? String(this.options.opacity) : '';
    // runs after the move handler of SortableJS, which is added before the drag starts
    this.onMove = (event: Event) => {
      if ((event as MouseEvent).buttons === 0) {
        // as in jQuery UI, a move with no button held ends the drag: the button was let go where the page does not
        // hear it, as in another window
        const up = event.type === 'mousemove' ? 'mouseup' : 'pointerup';
        const Constructor = event.constructor as typeof MouseEvent;
        event.currentTarget!.dispatchEvent(new Constructor(up, event as MouseEvent));
      } else if (this.options.axis) {
        // as in jQuery UI, the helper keeps to the axis
        ghost.style.transform = ghost.style.transform.replace(/matrix\(([^)]*)\)/, (match, values: string) => {
          const matrix = values.split(',');
          matrix[this.options.axis === 'x' ? 5 : 4] = '0';
          return `matrix(${matrix.join(',')})`;
        });
      }
    };
    for (const type of MOVES) document.addEventListener(type, this.onMove);

    const { placeholder } = this.options;
    const classes = typeof placeholder === 'string' ? placeholder.split(/\s+/).filter(Boolean) : [];
    this.placeholder = $(document.createElement(item.tagName)).addClass([...classes, 'ui-sortable-placeholder']);
    this.item = item;
    this.addedClasses = classes.filter((name) => !item.classList.contains(name));
    item.classList.add(...this.addedClasses);
    this.hidden = [];
    if (classes.length) this.hideContent();
    else {
      this.hidden.push([item, 'visibility', item.style.visibility]);
      item.style.visibility = 'hidden';
    }

    this.over = this.el;
    this.trigger('start', evt.originalEvent, this.ui(item));
    for (const list of this.connected()) list.trigger('activate', evt.originalEvent, this.ui(item, this.el));
  }

  // the item stays as an empty place with the placeholder classes; the cells of a row stay, as the placeholder of
  // jQuery UI is a row of empty cells
  hideContent() {
    const item = this.item!;
    const hide = (el: HTMLElement, name: StyleName, value: string) => {
      this.hidden.push([el, name, el.style[name]]);
      el.style[name] = value;
    };
    // the item and its cells lose only their text and keep the look of the placeholder; every other element is
    // hidden itself, as visibility: visible shows through a hidden parent
    hide(item, 'color', 'transparent');
    for (const el of item.querySelectorAll<HTMLElement>('*')) {
      if (el.tagName === 'TD' || el.tagName === 'TH') hide(el, 'color', 'transparent');
      else hide(el, 'visibility', 'hidden');
    }
  }

  // jQuery UI tells this list about every new place of the item, and the list the item comes into as well, even
  // when it is this one
  change(evt: SortableEvent) {
    this.trigger('change', evt.originalEvent, this.ui(evt.item));
    if (evt.to === this.over) return;
    this.over = evt.to;
    instanceOf(evt.to)?.trigger('change', evt.originalEvent, this.ui(evt.item, this.el));
  }

  // takes back what start did
  restoreItem() {
    this.item!.classList.remove(...this.addedClasses);
    for (const [el, name, value] of this.hidden) el.style[name] = value;
    for (const type of MOVES) document.removeEventListener(type, this.onMove!);
    this.item = this.onMove = undefined;
    this.hidden = [];
  }

  // SortableJS tells no end of a drag that a destroy ends, and leaves its helper and its marks on the item behind,
  // also on an item pressed before the drag starts
  abandonDrag() {
    const { dragged } = Sortable;
    if (dragged) {
      const { ghostClass, chosenClass } = this.sortable.options;
      dragged.classList.remove(ghostClass!, chosenClass!);
      dragged.style.willChange = '';
    }
    if (!this.item) return;
    this.restoreItem();
    this.helper!.remove();
    this.placeholder!.remove();
  }

  stop(evt: SortableEvent) {
    const { item, from, to, originalEvent } = evt;
    this.restoreItem();
    try {
      // the order of jQuery UI
      this.trigger('beforeStop', originalEvent, this.ui(item));
      this.helper = undefined;
      // in case a plugin put it on the page
      this.placeholder!.remove();
      if (from !== to || evt.oldIndex !== evt.newIndex) this.trigger('update', originalEvent, this.ui(item));
      if (from !== to) {
        this.trigger('remove', originalEvent, this.ui(item));
        const receiver = instanceOf(to);
        receiver?.trigger('receive', originalEvent, this.ui(item, this.el));
        receiver?.trigger('update', originalEvent, this.ui(item, this.el));
      }
      for (const list of this.connected()) list.trigger('deactivate', originalEvent, this.ui(item, this.el));
      this.trigger('stop', originalEvent, this.ui(item));
      this.placeholder = undefined;
    } finally {
      // after the callbacks, as a click they make is not the one of the drop
      guardClick(item);
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    // SortableJS ends the drag that goes on when any list is destroyed: the drag of another list goes on, unless its
    // item is in this list
    const owner = dragOwner();
    if (owner && owner !== this.sortable) {
      if (Sortable.dragged!.parentNode === this.el) {
        // ended by the list it goes on in, which takes its own listeners off the document
        instanceOf(owner.el)?.abandonDrag();
        owner._onDrop();
      }
      this.sortable._onDrop = () => {};
    } else this.abandonDrag();
    this.sortable.destroy();
    this.$el.removeClass('ui-sortable').off('iitcsortableremove').removeData(DATA_KEY);
    // the handles of the lists inside it are theirs
    this.handles.removeClass('ui-sortable-handle');
  }

  disable() {
    this.option('disabled', true);
  }

  enable() {
    this.option('disabled', false);
  }

  option(key?: string | SortableUiOptions, ...value: unknown[]) {
    if (key === undefined) return { ...this.options };
    if (typeof key === 'string' && !value.length) return this.options[key] ?? null;
    Object.assign(this.options, typeof key === 'string' ? { [key]: value[0] } : key);
    this.applyOptions();
    this.markHandles();
    return undefined;
  }

  refresh() {
    this.markHandles();
  }

  refreshPositions() {}

  toArray(options: { item?: Element; attribute?: string } = {}) {
    return this.items()
      .toArray()
      .map((item) => $(options.item || item).attr(options.attribute || 'id') || '');
  }

  widget() {
    return this.$el;
  }
}

/**
 * Makes lists sortable, or calls a method of their sorting, as the sortable widget of jQuery UI does
 *
 * @param {Object|string} [options] - Options of jQuery UI, or the name of a method
 * @param {...*} args - Arguments of the method
 * @returns {jQuery|*} The lists, or what the method of the first list returned
 */
$.fn.sortable = function (this: JQuery, options?: SortableUiOptions | string, ...args: unknown[]) {
  if (typeof options === 'string') {
    // of the first list, without an error for a list that is not sortable
    if (options === 'instance') return instanceOf(this[0]);
    let result: unknown;
    this.each((_, el) => {
      const instance = instanceOf(el);
      if (!instance) {
        throw new Error(`cannot call methods on sortable prior to initialization; attempted to call method '${options}'`);
      }
      if (!METHODS.includes(options as Method)) throw new Error(`no such method '${options}' for sortable widget instance`);
      const value = (instance[options as Method] as (...methodArgs: unknown[]) => unknown)(...args);
      if (value !== undefined) {
        result = value;
        return false;
      }
    });
    return result === undefined ? this : result;
  }

  return this.each((_, el) => {
    const instance = instanceOf(el);
    if (instance) instance.option(options ?? {});
    else new JQuerySortable(el, options);
  });
} as JQuery['sortable'];
