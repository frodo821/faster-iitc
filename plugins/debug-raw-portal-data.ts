// @author         jonatkins
// @name           Debug: Raw portal JSON data
// @category       Portal Info
// @version        0.2.8
// @description    Developer debugging aid: Add a link to the portal details to show the raw data of a portal.

import type { FieldLayer, LinkLayer } from '../core/code/map_renderer';
import type { PortalMarker } from '../core/code/portal_marker';

interface RawData {
  (): void;
  setupCallback(): void;
  addLink(): void;
  showPortalData(guid: string): void;
}

declare global {
  interface IITCPlugins {
    rawdata: RawData;
  }
}

const changelog = [
  {
    version: '0.2.8',
    changes: ['Refactoring: use IITC.portal API instead of legacy globals'],
  },
  {
    version: '0.2.7',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.6',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.5',
    changes: ['Added human readable timestamp for portal links and fields'],
  },
];

// use own namespace for plugin
window.plugin.rawdata = function () {} as RawData;

window.plugin.rawdata.setupCallback = function () {
  window.addHook('portalDetailsUpdated', window.plugin.rawdata.addLink);
};

window.plugin.rawdata.addLink = function () {
  document
    .querySelectorAll('.linkdetails')
    .forEach((linkdetails) =>
      linkdetails.insertAdjacentHTML(
        'beforeend',
        `<aside><a onclick="window.plugin.rawdata.showPortalData('${window.selectedPortal}')" data-popover="Display raw data of the portal">Raw Data</a></aside>`
      )
    );
};

window.plugin.rawdata.showPortalData = function (guid) {
  if (!window.portals[guid]) {
    console.warn('Error: failed to find portal details for guid ' + guid + ' - failed to show debug data');
    return;
  }

  const data = (window.portals[guid] as PortalMarker).options.data;
  const ts = (window.portals[guid] as PortalMarker).options.timestamp;

  const title = 'Raw portal data: ' + (data.title || '<no title>');

  let body = `<b>Portal GUID</b>: <code>${guid}</code><br />
              <b>Entity timestamp</b>: <code>${ts}</code> - ${window.unixTimeToDateTimeString(ts, true)}<br />
              <b>Portal map data</b>: <pre>${JSON.stringify(data, null, 2)}</pre>`;

  const details = IITC.portal.details.get(guid);
  if (details) {
    body += '<b>Portal details:</b><pre>' + JSON.stringify(details, null, 2) + '</pre>';
  }

  body += '<p><b>Links referencing this portal</b></p>';
  let haslinks = false;
  const linkGuids = IITC.portal.getLinks(guid);
  linkGuids.in.concat(linkGuids.out).forEach(function (lguid) {
    const l: LinkLayer = window.links[lguid];
    const ld = l.options.data;
    body += `<b>Link GUID</b>: <code>${l.options.guid}</code><br />
             <b>Entity timestamp</b>: <code>${ld.timestamp}</code> - ${window.unixTimeToDateTimeString(ld.timestamp, true)}<br />
             <pre>${JSON.stringify(ld, null, 2)}</pre>`;
    haslinks = true;
  });

  if (!haslinks) body += '<p>No links to/from this portal</p>';

  body += '<p><b>Fields referencing this portal</b></p>';
  let hasfields = false;
  const fieldGuids = IITC.portal.getFields(guid);
  fieldGuids.forEach(function (fguid) {
    const f: FieldLayer = window.fields[fguid];
    const fd = f.options.data;
    body += `<b>Field guid</b>: <code>${f.options.guid}</code><br />
             <b>Entity timestamp</b>: <code>${fd.timestamp}</code> - ${window.unixTimeToDateTimeString(fd.timestamp, true)}<br />
             <pre>${JSON.stringify(fd, null, 2)}</pre>`;
    hasfields = true;
  });
  if (!hasfields) body += '<p>No fields linked to this portal</p>';

  window.dialog({
    title: title,
    html: body,
    id: 'dialog-rawdata',
    width: 'auto',
    dialogClass: 'ui-dialog-rawdata',
  });
};

const setup = function () {
  window.plugin.rawdata.setupCallback();
};
