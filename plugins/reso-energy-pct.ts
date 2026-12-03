// @author         xelio
// @name           Reso energy % in portal details
// @category       Portal Info
// @version        0.1.5
// @description    Show resonator energy percentage on resonator energy bar in portal details panel.

interface ResoEnergyPctInPortalDetail {
  (): void;
  updateMeter(): void;
}

declare global {
  interface IITCPlugins {
    resoEnergyPctInPortalDetail: ResoEnergyPctInPortalDetail;
  }
}

const changelog = [
  {
    version: '0.1.5',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.4',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.3',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.resoEnergyPctInPortalDetail = function () {} as ResoEnergyPctInPortalDetail;

window.plugin.resoEnergyPctInPortalDetail.updateMeter = function () {
  document.querySelectorAll<HTMLElement>('span.meter-level').forEach(function (meter) {
    meter.style.setProperty('word-spacing', '-1px');
    meter.style.setProperty('text-align', 'left');
    meter.style.setProperty('font-size', '90%');
    meter.style.setProperty('padding-left', '2px');

    const matchResult = meter.parentElement!.getAttribute('data-popover')!.match(/\((\d*%)\)/);
    if (matchResult) {
      const html = meter.innerHTML + '<div style="position:absolute;right:0;top:0">' + matchResult[1] + '</div>';
      meter.innerHTML = html;
    }
  });
};

const setup = function () {
  window.addHook('portalDetailsUpdated', window.plugin.resoEnergyPctInPortalDetail.updateMeter);
};
