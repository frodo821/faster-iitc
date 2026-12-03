import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap, addLabelCss } from './boundary/_leaflet.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

// the WebGL label layer, with the real Leaflet; jsdom has no WebGL nor text metrics, so these specs check the
// layout, the parsing of the CSS, which markers it takes, and the instance buffer

const { L, window: win } = realLeaflet();
addLabelCss(win);
let GLLabelLayer;
{
  const stubL = globalThis.L;
  globalThis.L = L;
  globalThis.IITC.map ||= {};
  try {
    await import('../core/code/map_labels_gl.js');
    GLLabelLayer = IITC.map.GLLabelLayer;
  } finally {
    globalThis.L = stubL;
  }
}

// every character is 6 pixels wide
const measure = (text) => text.length * 6;

describe('IITC.map.GLLabelLayer', () => {
  describe('layoutText', () => {
    const layout = (text, width, lines) => GLLabelLayer.layoutText(text, width, measure, lines);

    it('keeps a text that fits on one line', () => {
      expect(layout('Shrine', 80)).to.deep.equal(['Shrine']);
    });

    it('wraps at spaces, collapsing white space', () => {
      expect(layout('Old   town hall gate', 60)).to.deep.equal(['Old town', 'hall gate']);
    });

    it('lets a word wider than the box overflow', () => {
      expect(layout('Supercalifragilistic hall', 60)).to.deep.equal(['Supercalifragilistic', 'hall']);
    });

    it('wraps CJK text between any characters', () => {
      expect(layout('筑波山神社の大鳥居', 30)).to.deep.equal(['筑波山神社', 'の大鳥居']);
    });

    it('ends the last line kept with an ellipsis', () => {
      expect(layout('one two three four five six', 48, 2)).to.deep.equal(['one two', 'three…']);
    });
  });

  describe('parseTextShadow', () => {
    it('reads the shadows, with em lengths in pixels', () => {
      expect(GLLabelLayer.parseTextShadow('0 0 1px black, 0 0 1em black, 0 0 0.2em black', 11)).to.deep.equal([
        { color: 'black', x: 0, y: 0, blur: 1 },
        { color: 'black', x: 0, y: 0, blur: 11 },
        { color: 'black', x: 0, y: 0, blur: 2.2 },
      ]);
    });

    it('reads computed values, with the color first', () => {
      expect(GLLabelLayer.parseTextShadow('rgb(0, 0, 0) 1px 2px 3px', 10)).to.deep.equal([{ color: 'rgb(0, 0, 0)', x: 1, y: 2, blur: 3 }]);
    });

    it('has no shadow for none', () => {
      expect(GLLabelLayer.parseTextShadow('none', 10)).to.deep.equal([]);
    });
  });

  describe('textOf', () => {
    it('takes plain text and numbers, decoding entities, and refuses markup', () => {
      expect(GLLabelLayer.textOf('Gate')).to.equal('Gate');
      expect(GLLabelLayer.textOf(7)).to.equal('7');
      expect(GLLabelLayer.textOf('A &amp; B')).to.equal('A & B');
      expect(GLLabelLayer.textOf('<b>Gate</b>')).to.be.undefined;
    });
  });

  describe('on a map', () => {
    let stubL;
    let map;
    let layer;

    before(() => {
      stubL = globalThis.L;
      globalThis.L = L;
      GLLabelLayer.install();
    });
    after(() => {
      globalThis.L = stubL;
    });
    beforeEach(() => {
      map = createMap(L, win);
      layer = IITC.map.labels = new GLLabelLayer().addTo(map);
    });
    afterEach(() => {
      map.remove();
      IITC.map.labels = undefined;
    });

    const label = (latlng, html = 'Gate', options = {}) =>
      new L.Marker(latlng, {
        icon: new L.DivIcon({ className: 'plugin-portal-names', iconAnchor: [40, 0], iconSize: [80, 23], html }),
        interactive: false,
        ...options,
      }).addTo(map);

    it('takes non-interactive plain text markers of a registered class, and no others', () => {
      const taken = label([36.1, 140.1]);
      const interactive = label([36.1, 140.1], 'Gate', { interactive: true });
      expect(layer._labels.has(L.stamp(taken))).to.be.true;
      expect(layer._labels.has(L.stamp(interactive))).to.be.false;
      expect(interactive.getElement()).to.exist;
    });

    it('takes markers of classes plugins register', () => {
      GLLabelLayer.classes.add('plugin-test-label');
      try {
        const marker = new L.Marker([36.1, 140.1], { icon: new L.DivIcon({ className: 'plugin-test-label', html: 'x' }), interactive: false }).addTo(map);
        expect(marker.getElement()).to.be.undefined;
      } finally {
        GLLabelLayer.classes.delete('plugin-test-label');
      }
    });

    it('places a label image at the marker point less the icon anchor and the padding', () => {
      label([36.1, 140.1]);
      layer._build();
      const image = [...layer._labels.values()][0].image;
      // portal names clip their overflow, so the image is the padding box: 80 + 2 * 2 pixels wide
      expect([image.x, image.y]).to.deep.equal([-40, 0]);
      expect(image.canvas.width).to.equal(Math.ceil(84 * layer._ratio));
    });

    it('draws again at each step of a pinch, which fires zoom alone', () => {
      const render = sinon.stub(layer, '_render');
      // the handlers are taken as the layer is added
      layer.remove().addTo(map);
      render.resetHistory();
      // as TouchZoom moves the map: map._move from requestAnimationFrame, its timestamp in supressEvent
      map._move(map.getCenter(), 16.4, { pinch: true, round: false }, 1234.5);
      expect(render.callCount).to.equal(1);
      // other zooms fire move after zoom, which draws
      map.fire('zoom');
      expect(render.callCount).to.equal(1);
      render.restore();
    });

    it('draws each text once, and drops a label as its marker leaves the map', () => {
      const a = label([36.1, 140.1]);
      label([36.101, 140.1]);
      layer._build();
      expect(layer.stats.images).to.equal(1);
      expect(layer._count).to.equal(2);
      a.remove();
      layer._build();
      expect(layer._count).to.equal(1);
    });

    it('draws new images within a time budget per frame, nearest the center first, and the rest later', () => {
      layer.options.imageBudget = -1;
      label([36.1, 140.1], 'Center');
      label([36.103, 140.1], 'Far');
      layer._build();
      expect(layer._count).to.equal(1);
      expect(layer._drawn.find((l) => l.image).marker.options.icon.options.html).to.equal('Center');
      expect(layer._dirty).to.be.true;
      layer._build();
      expect(layer._count).to.equal(2);
    });

    it('draws lower labels above higher ones, as markers', () => {
      label([36.1, 140.1], 'Low');
      label([36.11, 140.1], 'High');
      layer._build();
      expect(layer._drawn.map((l) => l.marker.options.icon.options.html)).to.deep.equal(['High', 'Low']);
    });
  });
});
