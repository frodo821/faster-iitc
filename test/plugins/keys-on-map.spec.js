import { describe, it, before, after, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin } from './_run-plugin.js';

/* eslint-disable no-unused-expressions */

describe('keys-on-map', () => {
  let keysOnMap;

  // the keys plugin, as loaded by its own spec, is put back after
  let savedKeys;
  before(() => {
    savedKeys = window.plugin.keys;
    runPlugin('keys-on-map');
    keysOnMap = window.plugin.keysOnMap;
  });

  after(() => {
    if (savedKeys) window.plugin.keys = savedKeys;
    else delete window.plugin.keys;
  });
  afterEach(() => sinon.restore());

  it('adds its stylesheet', () => {
    keysOnMap.setupCSS();
    const style = [...document.head.querySelectorAll('style')].at(-1);
    expect(style.type).to.equal('text/css');
    expect(style.textContent).to.match(/^\.plugin-keys-on-map-key \{\s+font-size: 10px;\s+color: #FFFFBB;/);
    expect(style.textContent).to.contain('-webkit-text-size-adjust:none;');
  });

  it('draws the keys of every portal again, on refresh', () => {
    window.plugin.keys = { keys: { a: 1, b: 0, c: 3 } };
    keysOnMap.keyLayerGroup = { clearLayers: sinon.spy() };
    const keyUpdate = sinon.stub(keysOnMap, 'keyUpdate');
    keysOnMap.refreshAllKeys();
    expect(keysOnMap.keyLayerGroup.clearLayers.calledBefore(keyUpdate)).to.be.true;
    expect(keyUpdate.args).to.deep.equal([[{ guid: 'a' }], [{ guid: 'b' }], [{ guid: 'c' }]]);
  });

  it('asks for the keys plugin, once', () => {
    delete window.plugin.keys;
    globalThis.alert = sinon.spy();
    try {
      keysOnMap.keyUpdate({ guid: 'a' });
      keysOnMap.portalAdded({ portal: {} });
      expect(globalThis.alert.calledOnce).to.be.true;
    } finally {
      delete globalThis.alert;
    }
  });
});
