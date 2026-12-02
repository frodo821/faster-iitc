/**
 * @file Contains functions related to updating and displaying the current MindUnit scores in the game.
 * The MindUnit scores represent the current global score for each faction in Ingress.
 * @module game_status
 */

/** The answer of the getGameScore request. */
export interface GameScoreData {
  /** the MindUnits of the Enlightened, then of the Resistance */
  result?: [string, string];
  error?: string;
}

declare global {
  interface Window {
    updateGameScore(data?: GameScoreData): void;
  }
}

/**
 * Updates the game score displayed on the map.
 * This function queries the current global MindUnit score for each faction from the Ingress servers
 * and updates the display. The scores are displayed in a percentage format, showing the dominance of each faction.
 * If the data isn't available, this function attempts to fetch it from the server.
 *
 * @function updateGameScore
 * @param {Object} [data] - The game score data retrieved from the Ingress servers.
 *                          If not provided, the function will make a server request to fetch the data.
 */
window.updateGameScore = function (data?: GameScoreData) {
  if (!data) {
    // move the postAjax call onto a very short timer. this way, if it throws an exception, it won't prevent IITC booting
    setTimeout(function () {
      window.postAjax('getGameScore', {}, window.updateGameScore);
    }, 1);
    return;
  }

  if (data && data.result) {
    let e: number | string = parseInt(data.result[0]); // enlightened score in result[0]
    let r: number | string = parseInt(data.result[1]); // resistance score in result[1]
    const s = r + e;
    const rp = (r / s) * 100,
      ep = (e / s) * 100;
    r = window.digits(r);
    e = window.digits(e);
    const teamId = window.teamStringToId(window.PLAYER.team);
    const rs =
      '<span class="res" style="width:' + rp + '%;text-align: ' + (teamId === window.TEAM_RES ? 'right' : 'left') + ';">' + Math.round(rp) + '%</span>';
    const es =
      '<span class="enl" style="width:' + ep + '%;text-align: ' + (teamId === window.TEAM_ENL ? 'right' : 'left') + ';">' + Math.round(ep) + '%</span>';
    const gamestatElement = document.getElementById('gamestat');
    if (gamestatElement) {
      gamestatElement.innerHTML = teamId === window.TEAM_RES ? rs + es : es + rs;
      gamestatElement.addEventListener(
        'click',
        function () {
          window.updateGameScore();
        },
        { once: true }
      );
      // help cursor via “#gamestat span”
      const resMu = 'Resistance:\t' + r + ' MindUnits';
      const enlMu = 'Enlightened:\t' + e + ' MindUnits';
      gamestatElement.setAttribute('data-popover', teamId === window.TEAM_RES ? resMu + '\n' + enlMu : enlMu + '\n' + resMu);
    }
  } else if (data && data.error) {
    log.warn('game score failed to load: ' + data.error);
  } else {
    log.warn('game score failed to load - unknown reason');
  }

  // TODO: idle handling - don't refresh when IITC is idle!
  // (a string is evaluated, as upstream: this names the function and calls nothing)
  window.setTimeout('window.updateGameScore', window.REFRESH_GAME_SCORE * 1000);
};
