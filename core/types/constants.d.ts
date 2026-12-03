/**
 * The constants core/total-conversion-build.js puts on window, which core and plugins read (and a few plugins
 * change, so they are not readonly).
 */

declare global {
  interface Window {
    REFRESH: number;
    ZOOM_LEVEL_ADJ: number;
    ON_MOVE_REFRESH: number;
    MINIMUM_OVERRIDE_REFRESH: number;
    REFRESH_GAME_SCORE: number;
    MAX_IDLE_TIME: number;
    CHAT_REQUEST_SCROLL_TOP: number;
    COLOR_SELECTED_PORTAL: string;
    COLORS: string[];
    COLORS_LVL: string[];
    COLORS_MOD: Record<string, string>;
    ACCESS_INDICATOR_COLOR: string;
    RANGE_INDICATOR_COLOR: string;
    MIN_ZOOM: number;
    DEFAULT_ZOOM: number;
    DEFAULT_PORTAL_IMG: string;
    NOMINATIM: string;
    RESO_NRG: number[];
    HACK_RANGE: number;
    LINK_RANGE_MAC: number[];
    OCTANTS: string[];
    OCTANTS_ARROW: string[];
    DESTROY_RESONATOR: number;
    DESTROY_LINK: number;
    DESTROY_FIELD: number;
    CAPTURE_PORTAL: number;
    DEPLOY_RESONATOR: number;
    CREATE_LINK: number;
    CREATE_CONTROL_FIELD: number;
    COMPLETION_BONUS: number;
    UPGRADE_ANOTHERS_RESONATOR: number;
    RECLAIM_PORTAL_FROM_MACHINA: number;
    APPLY_PORTAL_MOD: number;
    DESTROY_PORTAL_MOD: number;
    MAX_PORTAL_LEVEL: number;
    MAX_RESO_PER_PLAYER: number[];
    BASE_HACK_COOLDOWN: number;
    FACTION_HACK_COOLDOWN: number;
    BASE_HACK_COUNT: number;
    TEAM_NONE: number;
    TEAM_RES: number;
    TEAM_ENL: number;
    TEAM_MAC: number;
    TEAM_TO_CSS: string[];
    TEAM_NAMES: string[];
    TEAM_CODES: string[];
    TEAM_CODENAMES: string[];
    TEAM_SHORTNAMES: string[];
    TEAM_NAME_NONE: string;
    TEAM_NAME_RES: string;
    TEAM_NAME_ENL: string;
    TEAM_NAME_MAC: string;
    TEAM_CODE_NONE: string;
    TEAM_CODE_RES: string;
    TEAM_CODE_ENL: string;
    TEAM_CODE_MAC: string;
  }
}

export {};
