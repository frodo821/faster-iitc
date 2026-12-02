import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of the parameters read from the stock Intel code: window.extractFromStock and the
 * window.niantic_params it fills. Baseline: upstream (see ./deviations.js).
 */

const VERSION = '0123456789abcdef0123456789abcdef01234567';
const ZOOM_TO_LEVEL = [8, 8, 8, 8, 7, 7, 7, 6, 6, 5, 4, 4, 3, 2, 2, 1, 1];
const TILES_PER_EDGE = [1, 1, 1, 40, 40, 80, 80, 320, 1000, 2000, 2000, 4000, 8000, 16000, 16000, 32000];

// what the minified stock code leaves on window: two-letter names
const stock = () => {
  const Zq = function () {};
  Zq.prototype.ab = new Function(`var h = {"X-CSRFToken": 1}; a.v="${VERSION}";`);
  Zq.prototype.cd = 'not a function';
  return {
    Zq,
    Zr: ZOOM_TO_LEVEL.slice(),
    Zs: TILES_PER_EDGE.slice(),
    // too short, not whole numbers, or with a long name: none of these is taken
    Zt: [8, 7, 6],
    Zu: [8, 7.5, 7, 6, 6, 5, 4, 4, 3, 2, 2, 1, 1],
    longName: [8, 8, 8, 8, 7, 7, 7, 6, 6, 5, 4, 4, 3, 2, 2, 1, 1, 0],
  };
};

describe('boundary: window.extractFromStock', () => {
  let saved;
  let added;

  let extractFromStock;

  before(async () => {
    const before = window.extractFromStock;
    await import('../../core/code/extract_niantic_parameters.js');
    extractFromStock = window.extractFromStock;
    window.extractFromStock = before;
  });

  beforeEach(() => {
    saved = { extractFromStock: window.extractFromStock, dialog: window.dialog, niantic_params: window.niantic_params };
    window.extractFromStock = extractFromStock;
    window.dialog = sinon.spy();
    added = [];
  });

  afterEach(() => {
    for (const key of added) delete window[key];
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete window[key];
      else window[key] = value;
    }
    sinon.restore();
  });

  const give = (props) => {
    Object.assign(window, props);
    added.push(...Object.keys(props));
  };

  it('finds the version and the tile parameters', () => {
    give(stock());
    window.extractFromStock();
    expect(window.niantic_params).to.deep.equal({ CURRENT_VERSION: VERSION, ZOOM_TO_LEVEL, TILES_PER_EDGE });
    expect(window.niantic_params.ZOOM_TO_LEVEL).to.equal(window.Zr);
    expect(window.dialog.called).to.be.false;
  });

  it('starts window.niantic_params anew at each call', () => {
    give(stock());
    window.extractFromStock();
    const first = window.niantic_params;
    window.extractFromStock();
    expect(window.niantic_params).to.not.equal(first);
  });

  it('tells the user and throws without the version', () => {
    const { Zr, Zs } = stock();
    give({ Zr, Zs });
    expect(() => window.extractFromStock()).to.throw('Error: IITC failed to extract CURRENT_VERSION string - cannot continue');
    expect(window.dialog.calledOnce).to.be.true;
    expect(window.dialog.firstCall.args[0].title).to.equal('IITC Broken');
    expect(window.niantic_params).to.deep.equal({ ZOOM_TO_LEVEL, TILES_PER_EDGE });
  });
});
