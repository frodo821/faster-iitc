import { describe, it, before, after, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin } from './_run-plugin.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

describe('debug-raw-portal-data', () => {
  const saved = {};
  let rawdata;

  before(() => {
    Object.assign(saved, { portal: IITC.portal, portals: window.portals, links: window.links, fields: window.fields });
    Object.assign(saved, { dialog: window.dialog, unixTimeToDateTimeString: window.unixTimeToDateTimeString, selectedPortal: window.selectedPortal });
    runPlugin('debug-raw-portal-data');
    rawdata = window.plugin.rawdata;
  });
  after(() => {
    IITC.portal = saved.portal;
    delete saved.portal;
    Object.assign(window, saved);
  });
  afterEach(() => sinon.restore());

  it('adds a link to every link box of the portal details', () => {
    const box = document.createElement('div');
    box.innerHTML = '<div class="linkdetails"><aside>a</aside></div><div class="linkdetails"></div>';
    document.body.append(box);
    window.selectedPortal = 'guid.16';
    try {
      rawdata.addLink();
      const link = '<aside><a onclick="window.plugin.rawdata.showPortalData(\'guid.16\')" data-popover="Display raw data of the portal">Raw Data</a></aside>';
      expect([...box.querySelectorAll('.linkdetails')].map((el) => el.innerHTML)).to.deep.equal(['<aside>a</aside>' + link, link]);
    } finally {
      box.remove();
    }
  });

  it('shows the data of the portal, its links and fields in a dialog', () => {
    window.dialog = sinon.spy();
    window.unixTimeToDateTimeString = (ts, full) => `T${ts}${full ? '!' : ''}`;
    window.portals = { p: { options: { timestamp: 5, data: { title: 'Home', team: 'E' } } } };
    window.links = { l1: { options: { guid: 'l1', data: { timestamp: 6 } } }, l2: { options: { guid: 'l2', data: { timestamp: 7 } } } };
    window.fields = { f1: { options: { guid: 'f1', data: { timestamp: 8 } } } };
    IITC.portal = {
      details: { get: () => ({ owner: 'me' }) },
      getLinks: () => ({ in: ['l1'], out: ['l2'] }),
      getFields: () => ['f1'],
    };

    rawdata.showPortalData('p');

    expect(window.dialog.calledOnce).to.be.true;
    const { html, ...options } = window.dialog.args[0][0];
    expect(options).to.deep.equal({ title: 'Raw portal data: Home', id: 'dialog-rawdata', width: 'auto', dialogClass: 'ui-dialog-rawdata' });
    const parts = [
      '<b>Portal GUID</b>: <code>p</code><br />',
      '<b>Entity timestamp</b>: <code>5</code> - T5!<br />',
      `<b>Portal map data</b>: <pre>${JSON.stringify({ title: 'Home', team: 'E' }, null, 2)}</pre>`,
      `<b>Portal details:</b><pre>${JSON.stringify({ owner: 'me' }, null, 2)}</pre>`,
      '<p><b>Links referencing this portal</b></p>',
      '<b>Link GUID</b>: <code>l1</code>',
      '<b>Link GUID</b>: <code>l2</code>',
      '<b>Entity timestamp</b>: <code>7</code> - T7!<br />',
      '<p><b>Fields referencing this portal</b></p>',
      '<b>Field guid</b>: <code>f1</code>',
    ];
    let at = 0;
    parts.forEach((part) => {
      const found = html.indexOf(part, at);
      expect(found, part).to.be.at.least(at);
      at = found + part.length;
    });
    expect(html).to.not.contain('No links');
    expect(html).to.not.contain('No fields');
  });

  it('says when there are no links or fields, and warns about unknown portals', () => {
    window.dialog = sinon.spy();
    window.portals = { p: { options: { timestamp: 5, data: {} } } };
    IITC.portal = { details: { get: () => undefined }, getLinks: () => ({ in: [], out: [] }), getFields: () => [] };
    rawdata.showPortalData('p');
    const { title, html } = window.dialog.args[0][0];
    expect(title).to.equal('Raw portal data: <no title>');
    expect(html).to.contain('<p>No links to/from this portal</p>');
    expect(html).to.contain('<p>No fields linked to this portal</p>');
    expect(html).to.not.contain('Portal details');

    const warn = sinon.stub(console, 'warn');
    rawdata.showPortalData('unknown');
    expect(warn.calledOnce).to.be.true;
    expect(window.dialog.calledOnce).to.be.true;
  });
});
