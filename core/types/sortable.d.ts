/**
 * SortableJS (core/external/Sortable-*.min.js), which boot.ts loads as the global `Sortable`: the parts that IITC
 * and its plugins use. https://github.com/SortableJS/Sortable
 */

export {};

declare global {
  interface SortableGroupOptions {
    name: string;
    pull?: boolean | 'clone' | ((to: Sortable, from: Sortable, dragEl: HTMLElement, event: Event) => boolean);
    put?: boolean | string | string[];
  }

  interface SortableEvent {
    /** The dragged element. */
    item: HTMLElement;
    from: HTMLElement;
    to: HTMLElement;
    oldIndex?: number;
    newIndex?: number;
    originalEvent?: Event;
  }

  interface SortableOptions {
    group?: string | SortableGroupOptions;
    animation?: number;
    delay?: number;
    delayOnTouchOnly?: boolean;
    disabled?: boolean;
    draggable?: string;
    handle?: string | null;
    filter?: string | null;
    preventOnFilter?: boolean;
    direction?: 'vertical' | 'horizontal' | ((evt: Event, target: HTMLElement, dragEl: HTMLElement) => string);
    ghostClass?: string;
    chosenClass?: string;
    dragClass?: string;
    forceFallback?: boolean;
    fallbackClass?: string;
    fallbackTolerance?: number;
    scroll?: boolean;
    scrollSensitivity?: number;
    scrollSpeed?: number;
    onStart?: (evt: SortableEvent) => void;
    onEnd?: (evt: SortableEvent) => void;
    onAdd?: (evt: SortableEvent) => void;
    onUpdate?: (evt: SortableEvent) => void;
    onRemove?: (evt: SortableEvent) => void;
    onChange?: (evt: SortableEvent) => void;
  }

  class Sortable {
    constructor(el: HTMLElement, options?: SortableOptions);
    el: HTMLElement;
    options: SortableOptions;
    option<K extends keyof SortableOptions>(name: K, value: SortableOptions[K]): void;
    option<K extends keyof SortableOptions>(name: K): SortableOptions[K];
    toArray(): string[];
    destroy(): void;
    /** Ends the drag that goes on; internal to SortableJS. */
    _onDrop(): void;

    /** The list a drag goes on in, once it started. */
    static active: Sortable | null;
    /** The item pressed or dragged. */
    static dragged: HTMLElement | null;
    /** The copy of the item that follows the pointer. */
    static ghost: HTMLElement | null;
    static get(el: HTMLElement): Sortable | undefined;
    static create(el: HTMLElement, options?: SortableOptions): Sortable;
  }

  interface Window {
    Sortable: typeof Sortable;
  }
}
