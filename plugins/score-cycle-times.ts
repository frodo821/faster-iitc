// @author         jonatkins
// @name           Scoring cycle / checkpoint times
// @category       Info
// @version        0.2.3
// @description    Show the times used for the septicycle and checkpoints for regional scoreboards.

interface ScoreCycleTimes {
  /** length of a checkpoint, in ms */
  CHECKPOINT: number;
  /** length of a cycle, in ms */
  CYCLE: number;
  locale: Intl.LocalesArgument;
  dateTimeFormat: Intl.DateTimeFormatOptions;
  formatRow(label: string, time: number): string;
  update(): void;
}

declare global {
  interface IITCPlugins {
    scoreCycleTimes: ScoreCycleTimes;
  }
}

const changelog = [
  {
    version: '0.2.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const scoreCycleTimes = {} as ScoreCycleTimes;
window.plugin.scoreCycleTimes = scoreCycleTimes;

scoreCycleTimes.CHECKPOINT = 5 * 60 * 60 * 1000; // 5 hours per checkpoint
scoreCycleTimes.CYCLE = 7 * 5 * scoreCycleTimes.CHECKPOINT; // 7 25-hour 'days' per cycle
scoreCycleTimes.locale = navigator.languages;
scoreCycleTimes.dateTimeFormat = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
};

scoreCycleTimes.formatRow = function (label, time) {
  const dateTime = new Date(time).toLocaleString(scoreCycleTimes.locale, scoreCycleTimes.dateTimeFormat);
  return '<tr><td>' + label + '</td><td>' + dateTime + '</td></tr>';
};

scoreCycleTimes.update = function () {
  // checkpoint and cycle start times are based on a simple modulus of the timestamp
  // no special epoch (other than the unix timestamp/javascript's 1970-01-01 00:00 UTC) is required

  // when regional scoreboards were introduced, the first cycle would have started at 2014-01-15 10:00 UTC - but it was
  // a few checkpoints in when scores were first added

  const now = Date.now();

  const cycleStart = Math.floor(now / scoreCycleTimes.CYCLE) * scoreCycleTimes.CYCLE;
  const cycleEnd = cycleStart + scoreCycleTimes.CYCLE;

  const checkpointStart = Math.floor(now / scoreCycleTimes.CHECKPOINT) * scoreCycleTimes.CHECKPOINT;
  const checkpointEnd = checkpointStart + scoreCycleTimes.CHECKPOINT;

  const html =
    '<table>' +
    scoreCycleTimes.formatRow('Cycle start', cycleStart) +
    scoreCycleTimes.formatRow('Previous checkpoint', checkpointStart) +
    scoreCycleTimes.formatRow('Next checkpoint', checkpointEnd) +
    scoreCycleTimes.formatRow('Cycle end', cycleEnd) +
    '</table>';

  const display = document.getElementById('score_cycle_times_display');
  if (display) display.innerHTML = html;

  setTimeout(scoreCycleTimes.update, checkpointEnd - now);
};

function setup() {
  const display = document.createElement('div');
  display.id = 'score_cycle_times_display';
  document.getElementById('sidebar')?.append(display);
  const style = document.createElement('style');
  style.textContent = '#score_cycle_times_display { color: #ffce00; }';
  document.head.append(style);

  scoreCycleTimes.update();
}
