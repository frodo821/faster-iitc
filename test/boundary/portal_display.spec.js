import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the portal details in the sidebar, as plugins see them: the portalSelected and
 * portalDetailsUpdated hooks and their data, the elements plugins add to, the templates they replace, and the
 * legacy globals they replace functions through.
 * Baseline: upstream.
 */

before(async () => {
  await import('../../core/code/utils.js');
  await import('../../core/code/portal.js');
  await import('../../core/code/portal_details.js');
  await import('../../core/code/portal_display.js');
  await import('../../core/code/portal_display_tools.js');
});

const GUID = 'portal-guid';

const resonators = (level) => Array.from({ length: 8 }, () => ({ level, energy: window.RESO_NRG[level], owner: 'agent' }));

const DETAILS = {
  guid: GUID,
  title: 'Portal',
  team: 'RESISTANCE',
  image: 'image.png',
  latE6: 1000000,
  lngE6: 2000000,
  level: 8,
  health: 100,
  resCount: 8,
  timestamp: 100,
  owner: 'agent',
  mods: [],
  resonators: resonators(8),
  history: { visited: true, captured: false, scoutControlled: false },
};

const marker = (details, full = true) => ({
  options: { guid: GUID, level: 8, data: details },
  getDetails: () => details,
  hasFullDetails: () => full,
  getLatLng: () => ({ lat: 1, lng: 2 }),
  setSelected: sinon.spy(),
});

describe('boundary: portal details in the sidebar', () => {
  let saved;
  let fired;

  beforeEach(() => {
    saved = {
      runHooks: window.runHooks,
      portals: window.portals,
      selectedPortal: window.selectedPortal,
      links: window.links,
      fields: window.fields,
      details: IITC.portal.details,
      renderDetails: IITC.portal.display.renderDetails,
      loadingStatusTemplate: IITC.portal.display.loadingStatusTemplate,
      setIndicators: IITC.portal.display.setIndicators,
      digits: window.digits,
      formatDistance: window.formatDistance,
      formatInterval: window.formatInterval,
      prettyEnergy: window.prettyEnergy,
      genFourColumnTable: window.genFourColumnTable,
    };
    fired = [];
    window.runHooks = (event, data) => fired.push([event, data]);
    window.portals = {};
    window.selectedPortal = null;
    window.links = {};
    window.fields = {};
    window.digits = (n) => String(n);
    window.formatDistance = (n) => n + 'm';
    window.formatInterval = (n) => n + 's';
    window.prettyEnergy = (n) => String(n);
    window.genFourColumnTable = (rows) => rows.map((row) => '<tr><td>' + row.join('</td><td>') + '</td></tr>').join('');
    IITC.portal.details = { get: () => undefined, isFresh: () => true, request: sinon.spy() };
    IITC.portal.display.setIndicators = sinon.spy();
    document.body.innerHTML = '<div id="sidebar"><div id="portaldetails"></div></div>';
  });

  afterEach(() => {
    Object.assign(window, {
      runHooks: saved.runHooks,
      portals: saved.portals,
      selectedPortal: saved.selectedPortal,
      links: saved.links,
      fields: saved.fields,
      digits: saved.digits,
      formatDistance: saved.formatDistance,
      formatInterval: saved.formatInterval,
      prettyEnergy: saved.prettyEnergy,
      genFourColumnTable: saved.genFourColumnTable,
    });
    IITC.portal.details = saved.details;
    IITC.portal.display.renderDetails = saved.renderDetails;
    IITC.portal.display.loadingStatusTemplate = saved.loadingStatusTemplate;
    IITC.portal.display.setIndicators = saved.setIndicators;
    document.body.innerHTML = '';
    sinon.restore();
  });

  it('fires portalDetailsUpdated with the marker, its details and their summary', () => {
    const portal = marker(DETAILS);
    IITC.portal.display.renderToSidebar(portal);

    const updated = fired.filter(([event]) => event === 'portalDetailsUpdated').map(([, data]) => data);
    expect(updated).to.have.length(1);
    expect(updated[0]).to.have.all.keys('guid', 'portal', 'portalDetails', 'portalData');
    expect(updated[0].guid).to.equal(GUID);
    expect(updated[0].portal).to.equal(portal);
    expect(updated[0].portalDetails).to.equal(DETAILS);
    expect(updated[0].portalData).to.deep.equal(IITC.portal.getSummaryData(DETAILS));
  });

  it('lays out the details in the elements plugins add to', () => {
    IITC.portal.display.renderToSidebar(marker(DETAILS));

    const details = document.getElementById('portaldetails');
    expect(details.className).to.equal('res');
    expect(details.querySelector('h3#portaltitle.title .value').textContent).to.equal('Portal');
    expect(details.querySelector('.imgpreview #level').textContent).to.equal('8');
    for (const selector of ['.mods', '#randdetails', '#resodetails', '.linkdetails', '#historydetails']) {
      expect(details.querySelector(selector), selector).to.not.be.null;
    }
    expect([...details.querySelectorAll('.linkdetails aside a')].map((a) => a.textContent)).to.deep.equal(['Portal link', 'Copy scanner link', 'Map links']);
    expect(details.querySelector('#historydetails #visited').className).to.equal('completed');
  });

  it('closes the details with the close button', () => {
    IITC.portal.display.renderToSidebar(marker(DETAILS));
    const renderDetails = sinon.spy();
    IITC.portal.display.renderDetails = renderDetails;
    document.querySelector('#portaltitle .close').click();
    expect(renderDetails.calledOnceWithExactly(null)).to.be.true;
  });

  it('uses the templates plugins replace, and fires no update until the details are loaded', () => {
    IITC.portal.display.loadingStatusTemplate = '<div id="portalStatus">Wait</div>';
    IITC.portal.display.renderToSidebar(marker({ ...DETAILS, mods: undefined, resonators: undefined }, false));
    expect(document.getElementById('portalStatus').textContent).to.equal('Wait');
    expect(fired.filter(([event]) => event === 'portalDetailsUpdated')).to.deep.equal([]);
  });

  it('fires portalSelected with the guids selected and unselected, and the event', () => {
    window.portals = { [GUID]: marker(DETAILS), other: marker(DETAILS) };
    window.selectedPortal = 'other';
    expect(window.selectPortal(GUID, 'click')).to.be.false;
    expect(fired).to.deep.equal([['portalSelected', { selectedPortalGuid: GUID, unselectedPortalGuid: 'other', event: 'click' }]]);
    expect(window.selectedPortal).to.equal(GUID);
    expect(window.portals.other.setSelected.calledOnceWithExactly(false)).to.be.true;
    expect(window.portals[GUID].setSelected.calledOnceWithExactly(true)).to.be.true;
    expect(window.selectPortal(GUID)).to.be.true;
  });

  it('lets plugins replace a function through its legacy global, and core calls the replacement', () => {
    const replacement = sinon.spy();
    window.renderPortalDetails = replacement;
    expect(IITC.portal.display.renderDetails).to.equal(replacement);

    window.portals = { [GUID]: marker(DETAILS) };
    IITC.portal.zoomToAndShow(GUID, [1, 2]);
    expect(replacement.calledOnceWithExactly(GUID)).to.be.true;
  });
});
