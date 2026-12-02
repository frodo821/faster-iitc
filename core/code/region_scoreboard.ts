/**
 * @file This file contains the code for displaying and handling the regional scoreboard.
 * @module region_scoreboard
 */

/** A getRegionScoreDetails answer: numbers come as strings. */
interface RegionScoreResult {
  regionName: string;
  /** average scores: Enlightened, Resistance */
  gameScore: string[];
  topAgents: { nick: string; team: string }[];
  /** checkpoint, Enlightened score, Resistance score */
  scoreHistory: string[][];
}

/** What the chart reads of a RegionScore. */
interface RegionScoreLike {
  CP_COUNT: number;
  getScoreMax(min_value?: number): number;
  getLastCP(): number;
  getCPScore(cp: number): [number, number] | undefined;
  getAvgScoreAtCP(faction: number, cp_idx: number): number;
}

/** What the dialog keeps of itself when it loads another region. */
interface DialogState {
  logscale: boolean | undefined;
  open: boolean[];
}

declare global {
  interface Window {
    RegionScoreboardSetup(): void;
  }
}

/**
 * Sets up and manages the main dialog for the regional scoreboard.
 *
 * @function RegionScoreboardSetup
 * @returns {Function} A setup function to initialize the scoreboard.
 */
window.RegionScoreboardSetup = (function () {
  let mainDialog: HTMLElement | undefined;
  let regionScore: RegionScore;
  let historyChart: HistoryChart;
  let checkpointCycleStart: Date;
  let timer: number | undefined;
  let requestedRegion: { latE6: number; lngE6: number };
  let dialogState: DialogState | undefined;
  const LOADING_TEXT = 'Loading regional scores...';

  /**
   * Interface to manage RegionScore data from server results.
   *
   * @class
   * @name RegionScore
   */
  class RegionScore {
    declare ori_data: RegionScoreResult;
    declare topAgents: RegionScoreResult['topAgents'];
    declare regionName: string;
    declare gameScore: string[];
    declare median: number[];
    declare CP_COUNT: number;
    declare CP_DURATION: number;
    declare CYCLE_DURATION: number;
    declare MAC_INTERVAL: number;
    /** sparse, by checkpoint: Enlightened and Resistance scores */
    declare checkpoints: [number, number][];
    declare cycleStartTime: Date;

    /**
     * @param {Object} serverResult - The data returned from the server for regional scores.
     */
    constructor(serverResult: RegionScoreResult) {
      this.ori_data = serverResult;
      this.topAgents = serverResult.topAgents;
      this.regionName = serverResult.regionName;
      this.gameScore = serverResult.gameScore;

      this.median = [-1, -1, -1];
      this.CP_COUNT = 35;
      this.CP_DURATION = 5 * 60 * 60 * 1000;
      this.CYCLE_DURATION = this.CP_DURATION * this.CP_COUNT;
      this.MAC_INTERVAL = 13; // Cycles
      this.checkpoints = [];

      // sparse: checkpoints missing from scoreHistory stay holes
      for (let i = 0; i < serverResult.scoreHistory.length; i++) {
        const h = serverResult.scoreHistory[i];
        this.checkpoints[parseInt(h[0])] = [parseInt(h[1]), parseInt(h[2])];
      }

      this.cycleStartTime = new Date(Math.floor(Date.now() / this.CYCLE_DURATION) * this.CYCLE_DURATION);
    }

    hasNoTopAgents() {
      return this.topAgents.length === 0;
    }

    getAvgScore(faction: number) {
      return parseInt(this.gameScore[faction === window.TEAM_ENL ? 0 : 1]);
    }

    getAvgScoreMax() {
      return Math.max(this.getAvgScore(window.TEAM_ENL), this.getAvgScore(window.TEAM_RES), 1);
    }

    getCPScore(cp: number): [number, number] | undefined {
      return this.checkpoints[cp];
    }

    getScoreMax(min_value?: number) {
      let max = min_value || 0;
      this.checkpoints.forEach((cp) => {
        max = Math.max(max, cp[0], cp[1]);
      });
      return max;
    }

    getCPSum() {
      const sums = [0, 0];
      this.checkpoints.forEach((cp) => {
        sums[0] += cp[0];
        sums[1] += cp[1];
      });
      return sums;
    }

    getAvgScoreAtCP(faction: number, cp_idx: number) {
      const idx = faction === window.TEAM_RES ? 1 : 0;

      let score = 0;
      let count = 0;
      const cp_len = Math.min(cp_idx, this.checkpoints.length);

      for (let i = 1; i <= cp_len; i++) {
        if (this.checkpoints[i] !== undefined) {
          score += this.checkpoints[i][idx];
          count++;
        }
      }

      if (count < cp_idx) {
        score += this.getScoreMedian(faction) * (cp_idx - count);
      }

      return Math.floor(score / cp_idx);
    }

    getScoreMedian(faction: number) {
      if (this.median[faction] < 0) {
        const idx = faction === window.TEAM_RES ? 1 : 0;
        let values = this.checkpoints.map(function (val) {
          return val[idx];
        });
        values = values.filter(function (n) {
          return n !== undefined;
        });
        this.median[faction] = this.findMedian(values);
      }

      return this.median[faction];
    }

    findMedian(values: number[]) {
      const len = values.length;
      const rank = Math.floor((len - 1) / 2);

      if (len === 0) return 0;

      let l = 0,
        m = len - 1;
      let b: number, i: number, j: number, x: number;
      while (l < m) {
        x = values[rank];
        i = l;
        j = m;
        do {
          while (values[i] < x) i++;
          while (x < values[j]) j--;
          if (i <= j) {
            b = values[i];
            values[i] = values[j];
            values[j] = b;
            i++;
            j--;
          }
        } while (i <= j);
        if (j < rank) l = i;
        if (rank < i) m = j;
      }
      return values[rank];
    }

    getLastCP() {
      if (this.checkpoints.length === 0) return 0;
      return this.checkpoints.length - 1;
    }

    // Machina stops linking and decays once every MAC_INTERVAL cycles ("extinction event")
    isMacPauseCycle(cycleStart: Date) {
      const index = Math.floor(cycleStart.getTime() / this.CYCLE_DURATION);
      return (index + 1) % this.MAC_INTERVAL === 0;
    }

    getCycleEnd() {
      return this.getCheckpointTime(this.CP_COUNT);
    }

    getCheckpointTime(cp: number) {
      return new Date(this.cycleStartTime.getTime() + this.CP_DURATION * cp);
    }
  }

  function showDialog() {
    const latLng = window.map.getCenter();

    const latE6 = Math.round(latLng.lat * 1e6);
    const lngE6 = Math.round(latLng.lng * 1e6);

    showRegion(latE6, lngE6);
  }

  /*
    function showScoreOf (region) {
      const latlng = regionToLatLong(region);
      const latE6 = Math.round(latLng.lat*1E6);
      const lngE6 = Math.round(latLng.lng*1E6);
      showRegion(latE6,lngE6);
    }
    */

  function showRegion(latE6: number, lngE6: number) {
    requestedRegion = { latE6: latE6, lngE6: lngE6 };
    // a reload keeps the state saved before an earlier load; a new dialog starts with defaults
    dialogState = getDialogState() || (mainDialog ? dialogState : undefined);

    if (!mainDialog) {
      if (window.useAppPanes()) {
        const style = 'position: absolute; top: 0; bottom: 0; width: 100%; max-width: 412px';
        mainDialog = document.createElement('div');
        mainDialog.className = 'safe-area-insets region-scoreboard-dialog';
        mainDialog.setAttribute('style', style);
        document.body.append(mainDialog);
      } else {
        // the content of the jQuery UI dialog
        mainDialog = (
          window.dialog({
            title: 'Region scores',
            html: LOADING_TEXT,
            width: 520,
            height: 600,
            closeCallback: onDialogClose,
          }) as JQuery
        )[0];
        mainDialog.classList.add('region-scoreboard-dialog');
      }
    }

    stopTimer();
    mainDialog.innerHTML = LOADING_TEXT;
    const region = requestedRegion;
    // ignore responses for a closed dialog or a superseded request
    // requestedRegion must be a new object for each request
    const isCurrent = () => mainDialog && region === requestedRegion;
    window.postAjax(
      'getRegionScoreDetails',
      { latE6: latE6, lngE6: lngE6 },
      (data: { result?: RegionScoreResult }) => isCurrent() && onRequestSuccess(data),
      () => isCurrent() && onRequestFailure()
    );
  }

  function onRequestFailure() {
    mainDialog!.innerHTML = 'Failed to load region scores - try again';
  }

  function onRequestSuccess(data: { result?: RegionScoreResult }) {
    if (data.result === undefined) {
      return onRequestFailure();
    }

    regionScore = new RegionScore(data.result);
    updateDialog(dialogState?.logscale);
    if (dialogState) {
      const { open } = dialogState;
      mainDialog!.querySelectorAll<HTMLDetailsElement>('details.scoreboard-section').forEach((section, i) => {
        if (open[i] !== undefined) section.open = open[i];
      });
    }
    startTimer();
  }

  function getDialogState(): DialogState | undefined {
    if (!mainDialog || !mainDialog.querySelector('.cellscore')) return;
    return {
      logscale: mainDialog.querySelector<HTMLInputElement>('input.logscale')?.checked,
      open: Array.from(mainDialog.querySelectorAll<HTMLDetailsElement>('details.scoreboard-section'), (section) => section.open),
    };
  }

  function updateDialog(logscale?: boolean) {
    const dialog = mainDialog!;
    checkpointCycleStart = regionScore.cycleStartTime;
    dialog.innerHTML =
      `<div class="cellscore">` +
      `<details class="scoreboard-section region-selection">` +
      `<summary><span>Region selection</span><span class="region-summary-name">${regionScore.regionName}</span></summary>` +
      `<form class="region-select-form">` +
      `<label>Region ID<input name="region" type="text" required placeholder="NR02-GOLF-12" value="${getRegionName(requestedRegion)}"></label>` +
      `<button type="submit">Show region</button>` +
      `<button class="map-center" type="button">Use map center</button>` +
      `</form>` +
      `<p class="region-error" role="alert" aria-live="polite"></p>` +
      `</details>` +
      `<details class="scoreboard-section" open>` +
      `<summary>Current scores</summary>` +
      `<div class="historychart">${createResults()}` +
      `<div class="history-chart-container">` +
      `<svg class="history-chart" width="400" height="133" viewBox="0 0 400 133"></svg>` +
      `<label><input type="checkbox" class="logscale"${logscale ? ' checked' : ''}> log</label>` +
      `</div></div>` +
      `</details>` +
      `<details class="scoreboard-section checkpoint-section" open>` +
      `<summary>Checkpoints</summary>` +
      `<div class="checkpoint-cycle-controls">` +
      `<button type="button" class="checkpoint-cycle-previous" aria-label="Previous checkpoint cycle">‹</button>` +
      `<input type="date" class="checkpoint-date" value="${formatCycleDateInput(checkpointCycleStart)}">` +
      `<button type="button" class="checkpoint-cycle-next" aria-label="Next checkpoint cycle">›</button>` +
      `<button type="button" class="checkpoint-cycle-current">Current cycle</button>` +
      `</div>` +
      `<div class="checkpoint-history">${createCheckpointTable(checkpointCycleStart)}</div>` +
      `</details>` +
      `<details class="scoreboard-section" open>` +
      `<summary>Top agents</summary><div>${createAgentTable()}</div>` +
      `</details>` +
      `</div>` +
      createTimers();

    // the elements of the dialog, all in the HTML above
    const find = <T extends Element = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;

    historyChart = new HistoryChart(find<SVGSVGElement>('svg.history-chart'));
    historyChart.update(regionScore, logscale);
    setupToolTips();

    const tooltip = createResultTooltip();
    const overview = dialog.querySelector('#overview');
    if (overview) IITC.popover.bind(overview, { html: IITC.utils.textToTable(tooltip) });

    find<HTMLFormElement>('.region-select-form').addEventListener('submit', function (event) {
      event.preventDefault();
      const regionName = this.querySelector<HTMLInputElement>('input[name="region"]')!.value;
      if (!window.plugin || !window.plugin.regions || !window.plugin.regions.getCellFromName) {
        find('.region-error').textContent = 'Enable the Ingress scoring regions plugin to select a region ID.';
        return;
      }

      const cell = window.plugin.regions.getCellFromName(regionName);
      if (!cell) {
        find('.region-error').textContent = 'Enter a valid region ID, for example NR02-GOLF-12.';
        return;
      }

      const center = cell.getLatLng();
      showRegion(Math.round(center.lat * 1e6), Math.round(center.lng * 1e6));
    });

    find('.map-center').addEventListener('click', showDialog);

    find('.checkpoint-cycle-previous').addEventListener('click', function () {
      checkpointCycleStart = new Date(checkpointCycleStart.getTime() - regionScore.CYCLE_DURATION);
      updateCheckpointHistory();
    });

    find('.checkpoint-cycle-next').addEventListener('click', function () {
      checkpointCycleStart = new Date(checkpointCycleStart.getTime() + regionScore.CYCLE_DURATION);
      updateCheckpointHistory();
    });

    find<HTMLInputElement>('.checkpoint-date').addEventListener('change', function () {
      if (this.value) {
        checkpointCycleStart = getCycleStartForDate(this.value);
        updateCheckpointHistory();
      }
    });

    find('.checkpoint-cycle-current').addEventListener('click', function () {
      checkpointCycleStart = regionScore.cycleStartTime;
      updateCheckpointHistory();
    });

    let swipeStart: { x: number; y: number } | undefined;
    const history = find('.checkpoint-history');
    history.addEventListener('touchstart', function (event) {
      const touch = event.touches[0];
      swipeStart = { x: touch.clientX, y: touch.clientY };
    });
    history.addEventListener('touchend', function (event) {
      if (!swipeStart) return;
      const touch = event.changedTouches[0];
      const deltaX = touch.clientX - swipeStart.x;
      const deltaY = touch.clientY - swipeStart.y;
      swipeStart = undefined;

      if (Math.abs(deltaX) < 50 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
      checkpointCycleStart = new Date(checkpointCycleStart.getTime() + (deltaX < 0 ? 1 : -1) * regionScore.CYCLE_DURATION);
      updateCheckpointHistory();
    });
    history.addEventListener('touchcancel', function () {
      swipeStart = undefined;
    });

    find<HTMLInputElement>('input.logscale').addEventListener('change', function () {
      historyChart.update(regionScore, this.checked);
      setupToolTips();
    });
  }

  function setupToolTips() {
    mainDialog!.querySelectorAll('g.checkpoint').forEach(function (elem) {
      function formatScore(idx: number, score_now: [number, number], score_last: [number, number] | undefined) {
        if (!score_now[idx]) return '';
        let res = window.digits(score_now[idx]);
        if (score_last && score_last[idx]) {
          const delta = score_now[idx] - score_last[idx];
          res += '\t(';
          if (delta > 0) res += '+';
          res += window.digits(delta) + ')';
        }
        return res;
      }

      let tooltip: string | undefined;
      const cp = parseInt(elem.getAttribute('data-cp')!);
      if (cp) {
        const score_now = regionScore.getCPScore(cp);
        const score_last = regionScore.getCPScore(cp - 1);
        const enl_str = score_now ? '\nEnl:\t' + formatScore(0, score_now, score_last) : '';
        const res_str = score_now ? '\nRes:\t' + formatScore(1, score_now, score_last) : '';

        tooltip = 'CP:\t' + cp + '\t-\t' + formatDayHours(regionScore.getCheckpointTime(cp)) + '\n<hr>' + enl_str + res_str;
      }

      IITC.popover.bind(elem, { html: IITC.utils.textToTable(tooltip!), className: 'checkpointtooltip' });
    });
  }

  function onDialogClose() {
    stopTimer();
    mainDialog = undefined;
  }

  function getCycleStartForDate(dateValue: string) {
    const [year, month, day] = dateValue.split('-').map(Number);
    const dayStart = new Date(year, month - 1, day).getTime();
    const dayEnd = new Date(year, month - 1, day + 1).getTime();
    const cycleDuration = regionScore.CYCLE_DURATION;

    // prefer the cycle starting on that day, as the date input shows cycle start dates
    // a cycle is longer than a day, so at most one starts on any day
    const startingThatDay = Math.ceil(dayStart / cycleDuration) * cycleDuration;
    return new Date(startingThatDay < dayEnd ? startingThatDay : Math.floor(dayStart / cycleDuration) * cycleDuration);
  }

  function formatCycleDateInput(cycleStart: Date) {
    const date = new Date(cycleStart.getTime());
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function updateCheckpointHistory() {
    mainDialog!.querySelector<HTMLInputElement>('.checkpoint-date')!.value = formatCycleDateInput(checkpointCycleStart);
    mainDialog!.querySelector('.checkpoint-history')!.innerHTML = createCheckpointTable(checkpointCycleStart);
  }

  function getRegionName(region: { latE6: number; lngE6: number }) {
    if (!window.plugin || !window.plugin.regions || !window.plugin.regions.getNameFromLatLng) return '';
    return window.plugin.regions.getNameFromLatLng({ lat: region.latE6 / 1e6, lng: region.lngE6 / 1e6 });
  }

  function createCheckpointTable(cycleStart: Date) {
    const showScores = cycleStart.getTime() === regionScore.cycleStartTime.getTime();
    const isMacPause = regionScore.isMacPauseCycle(cycleStart);
    const _invert = window.PLAYER.team === 'RESISTANCE';
    function order(_1: string, _2: string) {
      return (_invert ? [_2, _1] : [_1, _2]).join('');
    }
    const enl = { class: window.TEAM_TO_CSS[window.TEAM_ENL], name: window.TEAM_NAMES[window.TEAM_ENL] };
    const res = { class: window.TEAM_TO_CSS[window.TEAM_RES], name: window.TEAM_NAMES[window.TEAM_RES] };

    let table = isMacPause ? "<div class='mac_pause'>MAC paused</div>" : '';

    table +=
      `<table class="checkpoint_table"><thead><tr><th>CP</th><th>Time</th>` +
      (showScores ? order('<th>' + enl.name + '</th>', '<th>' + res.name + '</th>') : '') +
      `</tr>`;

    if (showScores) {
      const total = regionScore.getCPSum();

      table +=
        '<tr class="cp_total"><th></th><th></th>' +
        order('<th class="' + enl.class + '">' + window.digits(total[0]) + '</th>', '<th class="' + res.class + '">' + window.digits(total[1]) + '</th>') +
        '</tr>';
    }
    table += '</thead>';

    for (let cp = regionScore.CP_COUNT; cp > 0; cp--) {
      const checkpointDate = new Date(cycleStart.getTime() + regionScore.CP_DURATION * cp);
      const score = showScores ? regionScore.getCPScore(cp) : undefined;
      const class_e = score && score[0] > score[1] ? ' class="' + enl.class + '"' : '';
      const class_r = score && score[1] > score[0] ? ' class="' + res.class + '"' : '';

      const lastcheckpointDate = new Date(cycleStart.getTime() + regionScore.CP_DURATION * (cp - 1)).getDate();
      const dayChange = checkpointDate.getDate() !== lastcheckpointDate;
      const showDay = cp === 1 || cp === regionScore.CP_COUNT || dayChange;

      table +=
        `<tr ${dayChange ? "class='daychange'" : ''}>` +
        `<td>${cp}</td>` +
        `<td>${showDay ? formatDayHours(checkpointDate) : formatHours(checkpointDate)}</td>` +
        (showScores
          ? order(`<td${class_e}>${score ? window.digits(score[0]) : '–'}</td>`, `<td${class_r}>${score ? window.digits(score[1]) : '–'}</td>`)
          : '') +
        `</tr>`;
    }

    table += '</table>';
    return table;
  }

  function createAgentTable() {
    let agentTable = '<table><tr><th>#</th><th>Agent</th></tr>';

    for (let i = 0; i < regionScore.topAgents.length; i++) {
      const agent = regionScore.topAgents[i];
      agentTable +=
        '<tr>' + '<td>' + (i + 1) + '</td>' + '<td class="nickname ' + (agent.team === 'RESISTANCE' ? 'res' : 'enl') + '">' + agent.nick + '</td></tr>';
    }

    if (regionScore.hasNoTopAgents()) {
      agentTable += '<tr><td colspan="2"><i>no top agents</i></td></tr>';
    }
    agentTable += '</table>';

    return agentTable;
  }

  function createResults() {
    const maxAverage = regionScore.getAvgScoreMax();
    const order = window.PLAYER.team === 'RESISTANCE' ? [window.TEAM_RES, window.TEAM_ENL] : [window.TEAM_ENL, window.TEAM_RES];

    let result = '<table id="overview">';
    for (let t = 0; t < 2; t++) {
      const faction = order[t];
      const team = window.TEAM_NAMES[faction];
      const teamClass = window.TEAM_TO_CSS[faction];
      const teamCol = window.COLORS[faction];
      const barSize = Math.round((regionScore.getAvgScore(faction) / maxAverage) * 100);
      result +=
        `<tr><th class="${teamClass}">${team}</th>` +
        `<td class="${teamClass}">${window.digits(regionScore.getAvgScore(faction))}</td>` +
        `<td style="width:100%"><div style="background:${teamCol}; width: ${barSize}%; height: 1.3ex; border: 2px outset ${teamCol}; margin-top: 2px"> </td>` +
        `<td class="${teamClass}"><small>( ${window.digits(regionScore.getAvgScoreAtCP(faction, 35))} )</small></td>` +
        `</tr>`;
    }

    return result + '</table>';
  }

  function createResultTooltip() {
    const e_res = regionScore.getAvgScoreAtCP(window.TEAM_RES, regionScore.CP_COUNT);
    const e_enl = regionScore.getAvgScoreAtCP(window.TEAM_ENL, regionScore.CP_COUNT);
    const loosing_faction = e_res < e_enl ? window.TEAM_RES : window.TEAM_ENL;

    const order = loosing_faction === window.TEAM_ENL ? [window.TEAM_RES, window.TEAM_ENL] : [window.TEAM_ENL, window.TEAM_RES];

    function percentToString(score: number, total: number) {
      if (total === 0) return '50%';
      return Math.round((score / total) * 10000) / 100 + '%';
    }

    function currentScore() {
      let res = 'Current:\n';
      const total = regionScore.getAvgScore(window.TEAM_RES) + regionScore.getAvgScore(window.TEAM_ENL);
      for (let t = 0; t < 2; t++) {
        const faction = order[t];
        const score = regionScore.getAvgScore(faction);
        res += window.TEAM_NAMES[faction] + '\t' + window.digits(score) + '\t' + percentToString(score, total) + '\n';
      }

      return res;
    }

    function estimatedScore() {
      let res = '<hr>Estimated:\n';
      const total = e_res + e_enl;
      for (let t = 0; t < 2; t++) {
        const faction = order[t];
        const score = regionScore.getAvgScoreAtCP(faction, regionScore.CP_COUNT);
        res += window.TEAM_NAMES[faction] + '\t' + window.digits(score) + '\t' + percentToString(score, total) + '\n';
      }

      return res;
    }

    function requiredScore() {
      let res = '';
      const required_mu = Math.abs(e_res - e_enl) * regionScore.CP_COUNT + 1;
      res += '<hr>\n';
      res += window.TEAM_NAMES[loosing_faction] + ' requires:\t' + window.digits(Math.ceil(required_mu)) + ' \n';
      res += 'Checkpoint(s) left:\t' + (regionScore.CP_COUNT - regionScore.getLastCP()) + ' \n';

      return res;
    }

    return currentScore() + estimatedScore() + requiredScore();
  }

  function createTimers() {
    const nextcp = regionScore.getCheckpointTime(regionScore.getLastCP() + 1);
    const endcp = regionScore.getCycleEnd();

    return (
      `<div class="checkpoint_timers"><div class="checkpoint-timer-row">` +
      `<span>Next CP at: ${formatHours(nextcp)} (in <span id="cycletimer"></span>)</span>` +
      `<span>Cycle ends: ${formatDayHours(endcp)}</span>` +
      `</div></div>`
    );
  }

  function startTimer() {
    stopTimer();

    timer = window.setInterval(onTimer, 1000);
    onTimer();
  }

  function stopTimer() {
    if (timer) {
      window.clearInterval(timer);
      timer = undefined;
    }
  }

  function onTimer() {
    if (!regionScore || !mainDialog) return;
    const d = regionScore.getCheckpointTime(regionScore.getLastCP() + 1).getTime() - Date.now();
    const cycleTimer = mainDialog.querySelector('#cycletimer');
    if (cycleTimer) cycleTimer.innerHTML = formatMinutes(Math.max(0, Math.floor(d / 1000)));
  }

  function pad(n: number) {
    return window.zeroPad(n, 2);
  }

  function formatMinutes(sec: number) {
    const hours = Math.floor(sec / 3600);
    const minutes = Math.floor((sec % 3600) / 60);
    sec = sec % 60;

    return hours + ':' + pad(minutes) + ':' + pad(sec);
  }

  function formatHours(time: Date) {
    return IITC.utils.unixTimeToHHmm(time.getTime());
  }
  function formatDay(time: Date) {
    return pad(time.getDate()) + '.' + pad(time.getMonth() + 1);
  }
  function formatDayHours(time: Date) {
    return formatDay(time) + ' ' + formatHours(time);
  }

  return function setup() {
    if (window.useAppPanes()) {
      window.app.addPane('regionScoreboard', 'Region scores', 'leaderboard');
      window.addHook('paneChanged', function (pane: string) {
        if (pane === 'regionScoreboard') {
          showDialog();
        } else if (mainDialog) {
          mainDialog.remove();
          mainDialog = undefined;
          stopTimer();
        }
      });
    } else {
      IITC.toolbox.addButton({
        id: 'scoreboard',
        label: 'Region scores',
        title: 'View regional scoreboard',
        action: showDialog,
      });
    }
  };
})();

/**
 * Updates an SVG history chart for regional scores.
 */
class HistoryChart {
  declare svg: SVGSVGElement;
  declare regionScore: RegionScoreLike;
  declare logscale: boolean | undefined;
  declare svgTickText: string[];
  declare scaleFct: (y: number) => number;

  /**
   * @param {SVGElement} svg - The SVG element used to render the chart.
   */
  constructor(svg: SVGSVGElement) {
    this.svg = svg;
  }

  /**
   * Replace the chart content for the supplied score data and scale.
   *
   * @param {RegionScore} regionScore - The RegionScore object containing score data.
   * @param {boolean} logscale - Whether to use logarithmic scale for the chart.
   */
  update(regionScore: RegionScoreLike, logscale: boolean | undefined) {
    this.regionScore = regionScore;
    this.logscale = logscale;
    this.svgTickText = [];

    let max = this.regionScore.getScoreMax(10); // NOTE: ensure a min of 10 for the graph
    max *= 1.09; // scale up maximum a little, so graph isn't squashed right against upper edge
    this.setScaleType(max);

    this.svg.innerHTML =
      this.svgBackground() + this.svgAxis(max) + this.svgAveragePath() + this.svgFactionPath() + this.svgCheckPointMarkers() + this.svgTickText.join('');
  }

  svgFactionPath() {
    let svgPath = '';

    for (let t = 0; t < 2; t++) {
      const col = this.getFactionColor(t);
      const teamPaths: string[] = [];

      for (let cp = 1; cp <= this.regionScore.getLastCP(); cp++) {
        const score = this.regionScore.getCPScore(cp);
        if (score !== undefined) {
          const x = cp * 10 + 40;
          teamPaths.push(x + ',' + this.scaleFct(score[t]));
        }
      }

      if (teamPaths.length > 0) {
        svgPath += '<polyline points="' + teamPaths.join(' ') + '" stroke="' + col + '" fill="none" />';
      }
    }

    return svgPath;
  }

  svgCheckPointMarkers() {
    let markers = '';

    const col1 = this.getFactionColor(0);
    const col2 = this.getFactionColor(1);

    for (let cp = 1; cp <= this.regionScore.CP_COUNT; cp++) {
      const scores = this.regionScore.getCPScore(cp);

      markers += `<g class="checkpoint" data-cp="${cp}">` + `<rect x="${cp * 10 + 35}" y="10" width="10" height="100" fill="black" fill-opacity="0" />`;

      if (scores) {
        markers +=
          `<circle cx="${cp * 10 + 40}" cy="${this.scaleFct(scores[0])}" r="3" stroke-width="1" stroke="${col1}" fill="${col1}" fill-opacity="0.5" />` +
          `<circle cx="${cp * 10 + 40}" cy="${this.scaleFct(scores[1])}" r="3" stroke-width="1" stroke="${col2}" fill="${col2}" fill-opacity="0.5" />`;
      }

      markers += '</g>';
    }

    return markers;
  }

  svgBackground() {
    return '<rect x="0" y="1" width="400" height="132" stroke="#FFCE00" fill="#08304E" />';
  }

  svgAxis(max: number) {
    return '<path d="M40,110 L40,10 M40,110 L390,110" stroke="#fff" />' + this.createTicks(max);
  }

  createTicks(max: number) {
    const ticks = this.createTicksHorz();

    function addVTick(this: HistoryChart, i: number) {
      const y = this.scaleFct(i);

      ticks.push('M40,' + y + ' L390,' + y);
      this.svgTickText.push(
        '<text x="35" y="' +
          y +
          '" font-size="12" font-family="Roboto, Helvetica, sans-serif" text-anchor="end" fill="#fff">' +
          this.formatNumber(i) +
          '</text>'
      );
    }

    // vertical
    // first we calculate the power of 10 that is smaller than the max limit
    let vtickStep = Math.pow(10, Math.floor(Math.log10(max)));
    if (this.logscale) {
      for (let i = 0; i < 4; i++) {
        addVTick.call(this, vtickStep);
        vtickStep /= 10;
      }
    } else {
      // this could be between 1 and 10 grid lines - so we adjust to give nicer spacings
      if (vtickStep < max / 5) {
        vtickStep *= 2;
      } else if (vtickStep > max / 2) {
        vtickStep /= 2;
      }

      for (let ti = vtickStep; ti <= max; ti += vtickStep) {
        addVTick.call(this, ti);
      }
    }

    return '<path d="' + ticks.join(' ') + '" stroke="#fff" opacity="0.3" />';
  }

  createTicksHorz() {
    const ticks: string[] = [];
    for (let i = 5; i <= 35; i += 5) {
      const x = i * 10 + 40;
      ticks.push('M' + x + ',10 L' + x + ',110');
      this.svgTickText.push(
        '<text x="' + x + '" y="125" font-size="12" font-family="Roboto, Helvetica, sans-serif" text-anchor="middle" fill="#fff">' + i + '</text>'
      );
    }

    return ticks;
  }

  svgAveragePath() {
    let path = '';
    for (let faction = 1; faction < 3; faction++) {
      const col = window.COLORS[faction];

      const points: string[] = [];
      for (let cp = 1; cp <= this.regionScore.CP_COUNT; cp++) {
        const score = this.regionScore.getAvgScoreAtCP(faction, cp);

        const x = cp * 10 + 40;
        const y = this.scaleFct(score);
        points.push(x + ',' + y);
      }

      path += '<polyline points="' + points.join(' ') + '" stroke="' + col + '" stroke-dasharray="3,2" opacity="0.8" fill="none"/>';
    }

    return path;
  }

  setScaleType(max: number) {
    if (this.logscale) {
      if (!Math.log10)
        Math.log10 = function (x) {
          return Math.log(x) / Math.LN10;
        };

      // 0 cannot be displayed on a log scale, so we set the minimum to 0.001 and divide by lg(0.001)=-3
      this.scaleFct = function (y: number) {
        return Math.round(10 - (Math.log10(Math.max(0.001, y / max)) / 3) * 100);
      };
    } else {
      this.scaleFct = function (y: number) {
        return Math.round(110 - (y / max) * 100);
      };
    }
  }

  getFactionColor(t: number) {
    return t === 0 ? window.COLORS[window.TEAM_ENL] : window.COLORS[window.TEAM_RES];
  }

  formatNumber(num: number) {
    if (num >= 1_000_000_000) {
      return num / 1_000_000_000 + 'B';
    } else if (num >= 1_000_000) {
      return num / 1_000_000 + 'M';
    } else if (num >= 1_000) {
      return num / 1_000 + 'k';
    } else {
      return num.toString();
    }
  }
}
