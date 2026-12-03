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
const source = ['ts', 'js'].map((ext) => new URL(`../../plugins/scoreboard.${ext}`, import.meta.url)).find((url) => existsSync(url));
const { code } = await transform(readFileSync(source, 'utf8'), { loader: 'ts', format: 'esm' });
const { setup } = new Function(`${code}\nreturn { setup };`)();

const { L: realL } = realLeaflet();

const TEAM = { N: 0, R: 1, E: 2, M: 3 };

describe('scoreboard', () => {
  let stubL;
  let replaced;
  let zoom;
  let action;
  let hooks;

  const portal = (guid, team, level, { lat = 0.5, title = 'P', health = 100 } = {}) =>
    (window.portals[guid] = realL.circleMarker([lat, 0.5], { guid, team: TEAM[team], level, data: { title, health } }));
  const link = (guid, team, from, to) => (window.links[guid] = realL.polyline([from, to], { guid, team: TEAM[team] }));
  // geodesic polygons give their corners flat
  const field = (guid, team, points) => (window.fields[guid] = realL.polyline(points, { guid, team: TEAM[team] }));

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
      fields: window.fields,
      dialog: window.dialog,
      useAppPanes: window.useAppPanes,
      app: window.app,
      addHook: window.addHook,
      toolbox: IITC.toolbox,
    };
    zoom = 15;
    hooks = {};
    action = undefined;
    window.map = { getBounds: () => realL.latLngBounds([0, 0], [1, 1]), getZoom: () => zoom };
    window.portals = {};
    window.links = {};
    window.fields = {};
    window.dialog = sinon.spy();
    window.useAppPanes = () => false;
    window.app = { addPane: sinon.spy() };
    window.addHook = (event, callback) => (hooks[event] = callback);
    IITC.toolbox = { addButton: (button) => (action = button) };
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Object.assign(window, replaced);
    IITC.toolbox = replaced.toolbox;
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  it('adds a toolbox button that opens the scoreboard in a dialog, and its style', () => {
    setup();
    expect(action).to.include({ label: 'Scoreboard', title: 'Display a dynamic scoreboard in the current view' });
    // the last style: other specs may have left theirs
    const style = [...document.head.querySelectorAll('style')].at(-1);
    expect(style.textContent).to.match(/^\s+#scoreboard table \{ margin-top: 5px;/);
    expect(style.textContent).to.include('#scoreboard.mobile { position: absolute; top: 0; width: 100%; }');

    action.action();
    expect(window.dialog.calledOnce).to.be.true;
    expect(window.dialog.args[0][0]).to.deep.equal({
      html: '<div id="scoreboard"><p>Nothing to show!<p></div>',
      width: 'auto',
      dialogClass: 'ui-dialog-scoreboard',
      title: 'Scoreboard',
      id: 'Scoreboard',
    });
  });

  it('counts the portals, links and fields in view by team', () => {
    portal('e8', 'E', 8, { health: 90 });
    portal('e5', 'E', 5, { health: 75 });
    portal('eph', 'E', 0, { title: '' });
    portal('r3', 'R', 3, { health: 50 });
    portal('n', 'N', 0);
    portal('out', 'R', 8, { lat: 5 });
    link('l1', 'E', [0.5, 0.5], [5, 5]);
    link('l2', 'E', [5, 5], [6, 6]);
    link('l3', 'M', [0.1, 0.1], [0.2, 0.2]);
    field('f1', 'R', [
      [5, 5],
      [6, 6],
      [0.5, 0.5],
    ]);
    zoom = 14;
    setup();
    action.action();

    const header =
      '<table><colgroup><col><col class="enl"><col class="res"><col class="mac"></colgroup>' +
      '<tr><th>Metrics</th><th class="enl">Enlightened</th><th class="res">Resistance</th><th class="mac">__MACHINA__</th></tr>\n';
    const rows = [
      '<tr><td>Portals</td>,<td>2 + 1</td>,<td>1</td>,<td>0</td></tr>',
      '<tr><td>avg Level</td>,<td>6.5</td>,<td>3.0</td>,<td>-</td></tr>',
      '<tr><td>avg Health</td>,<td>82.5%</td>,<td>50.0%</td>,<td>-</td></tr>',
      '<tr><td>Level 8</td>,<td>1</td>,<td>-</td>,<td>-</td></tr>',
      '<tr><td>Max Level</td>,<td>8</td>,<td>3</td>,<td>-</td></tr>',
      '<tr><td>Links</td>,<td>1</td>,<td>0</td>,<td>1</td></tr>',
      '<tr><td>Fields</td>,<td>0</td>,<td>1</td>,<td>0</td></tr>',
    ];
    expect(window.dialog.args[0][0].html).to.equal(
      '<div id="scoreboard">' + header + rows.join(',') + '</table><p class="disclaimer"><b>Zoom in for a more accurate scoreboard!</b></p></div>'
    );
  });

  it('shows the scoreboard in its own pane in the app', () => {
    window.useAppPanes = () => true;
    setup();
    expect(window.app.addPane.calledOnceWith('plugin-Scoreboard', 'Scoreboard', 'scoreboard')).to.be.true;
    expect(action).to.be.undefined;

    portal('e8', 'E', 8);
    hooks.paneChanged('plugin-Scoreboard');
    const board = document.getElementById('scoreboard');
    expect(board.parentNode).to.equal(document.body);
    expect(board.className).to.equal('mobile');
    expect(board.querySelectorAll('tr')).to.have.length(8);
    expect(window.dialog.called).to.be.false;

    hooks.paneChanged('map');
    expect(document.getElementById('scoreboard')).to.be.null;
    hooks.paneChanged('map');
  });
});
