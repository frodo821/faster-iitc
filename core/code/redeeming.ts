/**
 * @file This file contains functions related to the handling of passcode redeeming in Ingress.
 * @module redeeming
 */

import type { DialogBox } from './dialog';

/* eslint-disable @typescript-eslint/no-explicit-any -- numbers of the rewards come from the Intel server as strings */
/** The rewards of a passcode, as the Intel server sends them. */
export interface PasscodeRewards {
  /** XM, a number in a string. */
  xm?: any;
  /** AP, a number in a string. */
  ap?: any;
  other?: string[];
  inventory?: {
    name: string;
    /** The level, a number or a string of one; 0 for items without levels. */
    awards: { level: any; count: number }[];
  }[];
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** The answer of the Intel server to a passcode. */
export interface RedeemResponse {
  error?: string;
  rewards?: PasscodeRewards;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the player data of the Intel server
  playerData?: any;
}

/** The request of a passcode, which keeps the passcode for the answer. */
export type RedeemRequest = JQuery.jqXHR & { passcode?: string };

declare global {
  interface Window {
    /** Short names of items by their lowercase name, for the short format of rewards. */
    REDEEM_SHORT_NAMES: Record<string, string>;
    /** What the HTTP status of a failed request means, by status. */
    REDEEM_STATUSES: Record<number, string>;
    handleRedeemResponse(data: RedeemResponse, textStatus: string, jqXHR: RedeemRequest): void;
    formatPasscodeLong(data: PasscodeRewards): string;
    formatPasscodeShort(data: PasscodeRewards): string;
    setupRedeem(): void;
  }
}

/**
 * Provides a scale factor for short names of various Ingress items used in passcode rewards.
 *
 * @constant
 * @name REDEEM_SHORT_NAMES
 * @type {Object}
 */
window.REDEEM_SHORT_NAMES = {
  'portal shield': 'S',
  'force amp': 'FA',
  'link amp': 'LA',
  heatsink: 'H',
  multihack: 'M',
  turret: 'T',
  'unusual object': 'U',
  resonator: 'R',
  'xmp burster': 'X',
  'power cube': 'C',
  media: 'M',
  'ultra strike': 'US',
  // names the rewards are given with now, which the names above miss (IITC-CE issue #587)
  'heat sink': 'H',
  'multi-hack': 'M',
  'softbank ultra link': 'SBUL',
  'ito en transmuter (+)': 'ITO+',
  'ito en transmuter (-)': 'ITO-',
};

/**
 * HTTP status codes and corresponding messages returned by the redemption API.
 *
 * @constant
 * @name REDEEM_STATUSES
 * @type {Object}
 */
window.REDEEM_STATUSES = {
  429: 'You have been rate-limited by the server. Wait a bit and try again.',
  500: 'Internal server error',
};

/**
 * Handles the response from the passcode redeeming API.
 *
 * @function handleRedeemResponse
 * @param {Object} data - The data returned by the API.
 * @param {string} textStatus - The status of the response.
 * @param {jqXHR} jqXHR - The jQuery wrapped XMLHttpRequest object.
 */
window.handleRedeemResponse = function (data: RedeemResponse, textStatus: string, jqXHR: RedeemRequest) {
  const passcode = jqXHR.passcode;

  if (data.error) {
    log.error('Error redeeming passcode "' + passcode + '": ' + data.error);
    window.dialog({
      title: 'Error: ' + passcode,
      html: '<strong>' + data.error + '</strong>',
    });
    return;
  }
  if (!data.rewards) {
    log.error('Error redeeming passcode "' + passcode + '": ', data);
    window.dialog({
      title: 'Error: ' + passcode,
      html: '<strong>An unexpected error occured</strong>',
    });
    return;
  }

  if (data.playerData) {
    window.PLAYER = data.playerData;
    window.setupPlayerStat();
  }

  let format = IITC.options.get('iitc.passcodeFormat');

  const formatHandlers: Record<string, (data: PasscodeRewards) => string> = {
    short: window.formatPasscodeShort,
    long: window.formatPasscodeLong,
  };
  if (!formatHandlers[format]) format = 'long';

  const html = formatHandlers[format](data.rewards);

  const buttons: Record<string, (this: HTMLElement) => void> = {};
  Object.keys(formatHandlers).forEach(function (label) {
    if (label === format) return;

    buttons[label.toUpperCase()] = function () {
      ($(this) as DialogBox).dialog('close');
      IITC.options.set('iitc.passcodeFormat', label);
      window.handleRedeemResponse(data, textStatus, jqXHR);
    };
  });

  // Display it
  window.dialog({
    title: 'Passcode: ' + passcode,
    html: html,
    buttons: buttons,
  });
};

/**
 * Formats passcode reward data into a long, detailed html string.
 *
 * @function formatPasscodeLong
 * @param {Object} data - The reward data.
 * @returns {string} Formatted string representing the detailed rewards.
 */
window.formatPasscodeLong = function (data: PasscodeRewards) {
  let html = '<p><strong>Passcode confirmed. Acquired items:</strong></p><ul class="redeemReward">';

  if (data.other) {
    data.other.forEach(function (item) {
      html += '<li>' + window.escapeHtmlSpecialChars(item) + '</li>';
    });
  }

  if (0 < data.xm) html += '<li>' + window.escapeHtmlSpecialChars(data.xm) + ' XM</li>';
  if (0 < data.ap) html += '<li>' + window.escapeHtmlSpecialChars(data.ap) + ' AP</li>';

  if (data.inventory) {
    data.inventory.forEach(function (type) {
      type.awards.forEach(function (item) {
        html += '<li>' + item.count + 'x ';

        let l = item.level;
        if (0 < l) {
          l = parseInt(l);
          html += '<span class="itemlevel" style="color:' + window.COLORS_LVL[l] + '">L' + l + '</span> ';
        }

        html += window.escapeHtmlSpecialChars(type.name) + '</li>';
      });
    });
  }

  html += '</ul>';
  return html;
};

/**
 * Formats passcode reward data into a short, concise html string.
 *
 * @function formatPasscodeShort
 * @param {Object} data - The reward data.
 * @returns {string} Formatted string representing the concise rewards.
 */
window.formatPasscodeShort = function (data: PasscodeRewards) {
  let awards: string[] = [];
  if (data.other) {
    // one argument only: given as map's callback, escapeHtmlSpecialChars took the index for its allowedTags, and threw
    awards = data.other.map((item) => window.escapeHtmlSpecialChars(item));
  }

  if (0 < data.xm) awards.push(window.escapeHtmlSpecialChars(data.xm) + ' XM');
  if (0 < data.ap) awards.push(window.escapeHtmlSpecialChars(data.ap) + ' AP');

  if (data.inventory) {
    data.inventory.forEach(function (type) {
      type.awards.forEach(function (item) {
        let str = '';
        if (item.count > 1) str += item.count + '&nbsp;';

        if (window.REDEEM_SHORT_NAMES[type.name.toLowerCase()]) {
          const shortName = window.REDEEM_SHORT_NAMES[type.name.toLowerCase()];

          let l = item.level;
          if (0 < l) {
            l = parseInt(l);
            str += '<span class="itemlevel" style="color:' + window.COLORS_LVL[l] + '">' + shortName + l + '</span>';
          } else {
            str += shortName;
          }
        } else {
          // no short name known
          let l = item.level;
          if (0 < l) {
            l = parseInt(l);
            str += '<span class="itemlevel" style="color:' + window.COLORS_LVL[l] + '">L' + l + '</span> ';
          }
          str += type.name;
        }

        awards.push(str);
      });
    });
  }

  return '<p class="redeemReward">' + awards.join(', ') + '</p>';
};

/**
 * Sets up the redeem functionality, binding to UI elements.
 *
 * @function setupRedeem
 */
window.setupRedeem = function () {
  (document.getElementById('redeem') as HTMLInputElement | null)?.addEventListener('keypress', function (e) {
    if (e.which !== 13) return;

    let passcode = this.value;
    passcode = passcode.replace(/[^\x20-\x7E]+/g, ''); // removes non-printable characters
    if (!passcode) return;

    const jqXHR = window.postAjax('redeemReward', { passcode: passcode }, window.handleRedeemResponse, function (response) {
      let extra = '';
      // a request blocked gives no response at all
      if (response?.status) {
        extra = (window.REDEEM_STATUSES[response.status] || 'The server indicated an error.') + ' (HTTP ' + response.status + ')';
      } else {
        extra = 'No status code was returned.';
      }
      window.dialog({
        title: 'Request failed: ' + passcode,
        html: '<strong>The HTTP request failed.</strong> ' + extra,
      });
    });
    (jqXHR as RedeemRequest).passcode = passcode;
  });
};
