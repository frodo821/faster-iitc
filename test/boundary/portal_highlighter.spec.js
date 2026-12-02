import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the portal highlighters, as plugins see them: registering with window.addPortalHighlighter, in the
 * old form (a function) or the new one ({highlight, setSelected}), the globals they read, switching through the
 * select control or the Android app, and restyling the portals.
 * Baseline: upstream.
 */

before(async () => {
  await import('../../core/code/utils.js');
  await import('../../core/code/portal.js');
  await import('../../core/code/portal_marker.js');
  await import('../../core/code/portal_highlighter.js');
});

describe('boundary: portal highlighters', () => {
  let saved;

  beforeEach(() => {
    saved = {
      highlighters: window._highlighters,
      current: window._current_highlighter,
      portals: window.portals,
      selectedPortal: window.selectedPortal,
      isApp: window.isApp,
      app: window.app,
      stored: localStorage.portal_highlighter,
    };
    window._highlighters = null;
    window._current_highlighter = undefined;
    window.portals = {};
    window.isApp = false;
    document.body.innerHTML = '<div class="leaflet-top leaflet-left"></div><div class="leaflet-control-scale-line"></div>';
  });

  afterEach(() => {
    window._highlighters = saved.highlighters;
    window._current_highlighter = saved.current;
    window.portals = saved.portals;
    window.selectedPortal = saved.selectedPortal;
    window.isApp = saved.isApp;
    window.app = saved.app;
    if (saved.stored === undefined) delete localStorage.portal_highlighter;
    else localStorage.portal_highlighter = saved.stored;
    document.body.innerHTML = '';
    sinon.restore();
  });

  it('offers the globals plugins read', () => {
    expect(window._no_highlighter).to.equal('No Highlights');
    expect(window.addPortalHighlighter).to.equal(IITC.portal.highlighter.add);
    expect(window.changePortalHighlights).to.equal(IITC.portal.highlighter.change);
    expect(window.highlightPortal).to.equal(IITC.portal.highlighter.highlight);
    expect(window.resetHighlightedPortals).to.equal(IITC.portal.highlighter.resetAll);
    expect(window.updatePortalHighlighterControl).to.equal(IITC.portal.highlighter.updateControl);
  });

  it('takes the first highlighter added for the current one, when none was chosen, and selects it', () => {
    const first = { highlight: sinon.spy(), setSelected: sinon.spy() };
    const second = { highlight: sinon.spy(), setSelected: sinon.spy() };
    window.addPortalHighlighter('First', first);
    window.addPortalHighlighter('Second', second);

    expect(window._highlighters).to.deep.equal({ First: first, Second: second });
    expect(window._highlighters.First).to.equal(first);
    expect(window._current_highlighter).to.equal('First');
    expect(first.setSelected.calledOnceWithExactly(true)).to.be.true;
    expect(second.setSelected.called).to.be.false;
  });

  it('selects a highlighter added under the name chosen before', () => {
    window._current_highlighter = 'Later';
    const later = { highlight: () => {}, setSelected: sinon.spy() };
    window.addPortalHighlighter('Other', () => {});
    window.addPortalHighlighter('Later', later);
    expect(later.setSelected.calledOnceWithExactly(true)).to.be.true;
  });

  it('wraps a highlighter given as a function, which gets {portal} and styles it', () => {
    const fn = sinon.spy();
    window.addPortalHighlighter('Old', fn);
    expect(window._highlighters.Old).to.deep.equal({ highlight: fn });

    const portal = { options: {} };
    window.highlightPortal(portal);
    expect(fn.calledOnceWithExactly({ portal })).to.be.true;
  });

  it('lists the highlighters in a select, and switches on change', () => {
    const a = { highlight: () => {}, setSelected: sinon.spy() };
    const b = { highlight: () => {}, setSelected: sinon.spy() };
    window.addPortalHighlighter('Zeta', a);
    window.addPortalHighlighter('Alpha', b);

    const select = document.getElementById('portal_highlight_select');
    expect(select.tagName).to.equal('SELECT');
    expect(select.parentElement).to.equal(document.body);
    expect([...select.options].map((o) => [o.value, o.textContent])).to.deep.equal([
      ['No Highlights', 'No Highlights'],
      ['Alpha', 'Alpha'],
      ['Zeta', 'Zeta'],
    ]);
    expect(select.value).to.equal('Zeta');
    expect(document.querySelector('.leaflet-top.leaflet-left').style.paddingTop).to.equal('20px');
    expect(document.querySelector('.leaflet-control-scale-line').style.marginTop).to.equal('25px');

    select.value = 'Alpha';
    select.dispatchEvent(new document.defaultView.Event('change'));

    expect(window._current_highlighter).to.equal('Alpha');
    expect(a.setSelected.lastCall.args).to.deep.equal([false]);
    expect(b.setSelected.lastCall.args).to.deep.equal([true]);
    expect(localStorage.portal_highlighter).to.equal('Alpha');
  });

  it('restyles every portal on change, the selected one as selected', () => {
    window.portals = { a: { setSelected: sinon.spy() }, b: { setSelected: sinon.spy() } };
    window.selectedPortal = 'b';
    window.addPortalHighlighter('H', () => {});

    window.changePortalHighlights(window._no_highlighter);

    expect(window._current_highlighter).to.equal('No Highlights');
    expect(window.portals.a.setSelected.calledOnceWithExactly(false)).to.be.true;
    expect(window.portals.b.setSelected.calledOnceWithExactly(true)).to.be.true;
    expect(window.highlightPortal({})).to.be.undefined;
  });

  it('hands the highlighters to the Android app instead of the select', () => {
    window.isApp = true;
    window.app = { addPortalHighlighter: sinon.spy(), setActiveHighlighter: sinon.spy() };
    document.body.innerHTML = '<select id="portal_highlight_select"></select>';

    window.addPortalHighlighter('One', () => {});
    window.addPortalHighlighter('Two', () => {});

    expect(window.app.addPortalHighlighter.args).to.deep.equal([['One'], ['Two']]);
    expect(window.app.setActiveHighlighter.args).to.deep.equal([['One']]);
    expect(document.getElementById('portal_highlight_select')).to.be.null;

    window.changePortalHighlights('Two');
    expect(window.app.setActiveHighlighter.lastCall.args).to.deep.equal(['Two']);
  });
});
