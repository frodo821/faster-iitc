// @author         jonatkins
// @name           Periodic refresh
// @category       Tweaks
// @version        0.1.3
// @description    For use for unattended display screens only, this plugin causes idle mode to be left once per hour.

interface PeriodicRefresh {
  (): void;
  wakeup(): void;
  setup(): void;
}

declare global {
  interface IITCPlugins {
    periodicRefresh: PeriodicRefresh;
  }
}

const changelog = [
  {
    version: '0.1.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

window.plugin.periodicRefresh = function () {} as PeriodicRefresh;

window.plugin.periodicRefresh.wakeup = function () {
  console.log('periodicRefresh: timer fired - leaving idle mode');
  window.idleReset();
};

window.plugin.periodicRefresh.setup = function () {
  const refreshMinutes = 60;

  setInterval(window.plugin.periodicRefresh.wakeup, refreshMinutes * 60 * 1000);
};

const setup = window.plugin.periodicRefresh.setup;
