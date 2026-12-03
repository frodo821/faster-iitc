import { existsSync, readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { transform } from 'esbuild';
import { realLeaflet } from '../boundary/_leaflet.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
// setup is not on window: the plugin runs as the build wraps it, with its JavaScript or its TypeScript compiled
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/linked-portals-show.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const { setup } = new Function(`${code}\nreturn { setup };`)();

const show = window.plugin.showLinkedPortal;
const { L: realL, window: win } = realLeaflet();
if (!realL.geodesicPolyline) win.eval(readFileSync(new URL('../../core/external/L.Geodesic.js', import.meta.url), 'utf8'));

const E6 = 1e6;

describe('linked-portals-show', () => {
  let stubL;
  let replaced;
  let hooks;
  let links;
  let details;

  // a link between the selected portal 'sel' at (0, 0) and another portal
  const addLink = (guid, other, lat, lng, outgoing) => {
    const [o, d] = outgoing
      ? [
          ['sel', 0, 0],
          [other, lat, lng],
        ]
      : [
          [other, lat, lng],
          ['sel', 0, 0],
        ];
    window.links[guid] = {
      options: { data: { oGuid: o[0], oLatE6: o[1] * E6, oLngE6: o[2] * E6, dGuid: d[0], dLatE6: d[1] * E6, dLngE6: d[2] * E6 } },
    };
    links[outgoing ? 'out' : 'in'].push(guid);
  };
  const container = () => document.getElementById('showLinkedPortal');

  before(() => {
    stubL = globalThis.L;
    globalThis.L = realL;
  });

  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    replaced = {
      map: window.map,
      portals: window.portals,
      links: window.links,
      addHook: window.addHook,
      digits: window.digits,
      selectedPortal: window.selectedPortal,
      portal: IITC.portal,
      popover: IITC.popover,
      utils: IITC.utils,
    };
    IITC.utils = { ...IITC.utils, isSmartphone: () => false };
    hooks = {};
    links = { in: [], out: [] };
    details = {};
    window.addHook = (event, callback) => (hooks[event] = callback);
    window.digits = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    window.portals = { sel: realL.circleMarker([0, 0], { data: { title: 'Selected' } }) };
    window.selectedPortal = 'sel';
    window.links = {};
    window.map = {
      getBounds: () => realL.latLngBounds([-1, -1], [1, 1]),
      panInside: sinon.spy(),
      fitBounds: sinon.spy(),
      getZoom: () => 15,
      addLayer: sinon.spy(),
      removeLayer: sinon.spy(),
    };
    IITC.portal = {
      getLinks: () => links,
      fixImageUrl: (url) => `fixed:${url}`,
      details: { get: (guid) => details[guid], request: sinon.stub() },
      display: { renderDetails: sinon.spy() },
      zoomToAndShow: sinon.spy(),
    };
    IITC.popover = { bind: sinon.spy() };
    document.body.innerHTML = '<div class="imgpreview"></div>';
    show.noimage = false;
    show.preview = null;
    setup();
  });

  afterEach(() => {
    Object.assign(window, replaced);
    IITC.portal = replaced.portal;
    IITC.popover = replaced.popover;
    IITC.utils = replaced.utils;
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  it('adds its style', () => {
    expect(document.head.querySelector('style').type).to.equal('text/css');
  });

  it('shows the linked portals under the portal image, outgoing first', () => {
    window.portals.near = realL.circleMarker([0.001, 0], { data: { title: 'Near <i>one</i>', image: 'img.jpg' } });
    details.far = { title: 'Far' };
    addLink('in1', 'far', 0, 2, false);
    addLink('out1', 'near', 0.001, 0, true);
    addLink('in2', 'gone', 0.5, 0.5, false);
    hooks.portalDetailsUpdated({ guid: 'sel' });

    expect(container().parentNode.className).to.equal('imgpreview');
    expect(container().outerHTML).to.equal(
      '<div id="showLinkedPortal">' +
        '<div class="link link1 outgoing"><div class="info">111m</div><div class="title">Near <i>one</i></div>' +
        '<img src="fixed:img.jpg" class="minImg" alt="Near &lt;i&gt;one&lt;/i&gt;"></div>' +
        '<div class="link link2 incoming"><div class="info">222km</div><div class="title">Far</div></div>' +
        '<div class="link link3 incoming outOfRange"><div class="info">78 626m</div><div class="title">Go to portal</div></div>' +
        '</div>'
    );
    const first = container().querySelector('.link1');
    expect($(first).data()).to.deep.equal({ guid: 'near', lat: 0.001, lng: 0, length: $(first).data('length'), direction: 'outgoing' });
    expect($(first).data('length')).to.be.closeTo(111.2, 0.1);

    expect(IITC.popover.bind.callCount).to.equal(3);
    expect(IITC.popover.bind.args[0][0]).to.equal(first);
    expect(IITC.popover.bind.args[0][1]).to.deep.equal({
      html:
        '<div style="font-weight:bold">Near &lt;i&gt;one&lt;/i&gt;</div><div>↴ outgoing link</div><div>111m</div>' + '<img src="fixed:img.jpg" class="minImg">',
    });
    expect(IITC.popover.bind.args[1][1].html).to.equal('<div style="font-weight:bold">Far</div><div>↳ incoming link</div><div>222 390m</div>');
  });

  it('shows 16 linked portals, and how many more there are', () => {
    for (let i = 0; i < 18; i++) addLink(`l${i}`, `p${i}`, 0.1, 0.1, i % 2 === 0);
    hooks.portalDetailsUpdated({ guid: 'sel' });
    expect(container().querySelectorAll('.link')).to.have.length(16);
    expect(container().lastElementChild.outerHTML).to.equal('<div class="overflow">2 more</div>');
  });

  it('marks the portal selected last, and drops the image when asked', () => {
    show.noimage = true;
    details.prev = { title: 'Previous' };
    addLink('l', 'prev', 0.1, 0.1, true);
    hooks.portalSelected({ selectedPortalGuid: 'prev', unselectedPortalGuid: 'prev' });
    hooks.portalSelected({ selectedPortalGuid: 'sel', unselectedPortalGuid: 'prev' });
    hooks.portalDetailsUpdated({ guid: 'sel' });
    expect(container().className).to.equal('noimage');
    expect(container().querySelector('.link').className).to.equal('link link1 outgoing lastportal');
  });

  it('goes to a linked portal on click, and loads the details of one out of range', () => {
    window.portals.near = realL.circleMarker([0.5, 0.5], { data: { title: 'Near' } });
    addLink('l1', 'near', 0.5, 0.5, true);
    addLink('l2', 'far', 5, 5, true);
    hooks.portalDetailsUpdated({ guid: 'sel' });
    const [near, far] = container().querySelectorAll('.link');

    near.dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
    expect(IITC.portal.display.renderDetails.calledOnceWith('near')).to.be.true;
    expect(window.map.panInside.called).to.be.false;

    const done = sinon.stub();
    IITC.portal.details.request.returns({ done });
    far.dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
    expect(IITC.portal.details.request.calledOnceWith('far')).to.be.true;
    expect(IITC.portal.display.renderDetails.calledOnce).to.be.true;

    far.setAttribute('aria-describedby', 'tip');
    document.body.insertAdjacentHTML('beforeend', '<div id="tip">old</div>');
    done.args[0][0]({ title: 'Far', image: 'f.jpg' });
    expect(far.outerHTML).to.equal(
      '<div class="link link2 outgoing" aria-describedby="tip"><div class="info">786km</div><div class="title">Far</div>' +
        '<img src="fixed:f.jpg" class="minImg" alt="Far"></div>'
    );
    expect(document.getElementById('tip').innerHTML).to.equal(
      '<div style="font-weight:bold">Far</div><div>↴ outgoing link</div><div>785 767m</div><img src="fixed:f.jpg" class="minImg">'
    );

    far.dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
    expect(window.map.panInside.calledOnce).to.be.true;
    expect(IITC.portal.zoomToAndShow.calledOnceWith('far')).to.be.true;
  });

  it('previews a link on the map while the pointer is over it', () => {
    window.portals.near = realL.circleMarker([0.5, 0.5], { data: { title: 'Near' } });
    addLink('l1', 'near', 0.5, 0.5, true);
    hooks.portalDetailsUpdated({ guid: 'sel' });
    const near = container().querySelector('.link');
    const addTo = sinon.spy(realL.LayerGroup.prototype, 'addTo');

    near.dispatchEvent(new document.defaultView.MouseEvent('mouseover', { bubbles: true }));
    expect(show.preview).to.be.instanceOf(realL.LayerGroup);
    expect(addTo.calledOnceWith(window.map)).to.be.true;
    const [marker, line] = show.preview.getLayers();
    expect(marker.getLatLng().equals([0.5, 0.5])).to.be.true;
    expect(marker.options).to.include({ color: '#C33', radius: 18, dashArray: '1,6' });
    expect(line).to.be.instanceOf(realL.Polyline);

    const preview = show.preview;
    const remove = sinon.spy(preview, 'remove');
    near.dispatchEvent(new document.defaultView.MouseEvent('mouseout', { bubbles: true }));
    expect(remove.calledOnce).to.be.true;
    expect(show.preview).to.be.null;
  });

  it('shows a link on the map on a long press, and toggles the image on a long press on the image', () => {
    window.portals.far = realL.circleMarker([5, 5], { data: { title: 'Far' } });
    addLink('l1', 'far', 5, 5, false);
    hooks.portalDetailsUpdated({ guid: 'sel' });

    $(container().querySelector('.link')).trigger('taphold');
    expect(show.preview).to.be.instanceOf(realL.LayerGroup);
    expect(window.map.fitBounds.calledOnce).to.be.true;
    const [bounds, options] = window.map.fitBounds.args[0];
    expect(bounds.map((ll) => [ll.lat, ll.lng])).to.deep.equal([
      [5, 5],
      [0, 0],
    ]);
    expect(options).to.deep.equal({ padding: [15, 15], maxZoom: 15 });

    // the long press bubbles up to the image, as it does with the taphold events of core/external/taphold.js
    expect(show.noimage).to.be.true;
    expect(container().className).to.equal('noimage');
    $('.imgpreview').trigger('taphold');
    expect(show.noimage).to.be.false;
    expect(container().className).to.equal('');
  });
});
