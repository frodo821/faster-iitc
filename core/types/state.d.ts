/**
 * The state core/total-conversion-build.js puts on window before the modules run, which core and plugins read and
 * change.
 */

import type { PortalMarker } from '../code/portal_marker';
import type { FieldLayer, LinkLayer } from '../code/map_renderer';

declare global {
  interface Window {
    IITC: IITCNamespace;
    /** the root logger; modules have their own `log` */
    log: Logger;
    iitcBuildDate: string;
    refreshTimeout: ReturnType<typeof setTimeout> | undefined;
    /** the guid of the portal selected, or null */
    selectedPortal: string | null;
    /** the circles of the range and of the hack range of the portal selected */
    portalRangeIndicator: L.Circle | null;
    portalAccessIndicator: L.Circle | null;
    /** the entities drawn, by guid */
    portals: Record<string, PortalMarker>;
    links: Record<string, LinkLayer>;
    fields: Record<string, FieldLayer>;
  }
}

export {};
