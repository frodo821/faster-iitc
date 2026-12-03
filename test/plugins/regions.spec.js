import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { readFileSync } from 'node:fs';

/* global L */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
window.zeroPad = window.zeroPad || ((number, length) => String(number).padStart(length, '0'));

// the plugin includes the S2 library into its setup; it reads its namespace as a bare S2 as well
Object.defineProperty(globalThis, 'S2', { get: () => window.S2, configurable: true });
new Function(readFileSync(new URL('../../plugins/external/s2geometry.js', import.meta.url), 'utf8'))();

await import('../../plugins/regions.js');

const regions = window.plugin.regions;
const cellAt = (lat, lng, level) => window.S2.S2Cell.FromLatLng({ lat, lng }, level);

describe('regions', () => {
  let center;

  beforeEach(() => {
    center = { lat: 35.68, lng: 139.76 };
    sinon.stub(window.map, 'getCenter').callsFake(() => center);
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('regionName', () => {
    it('names level 6 cells on even and odd faces', () => {
      expect(regions.regionName(cellAt(51.5, -0.12, 6))).to.equal('NR02-JULIET-11');
      expect(regions.regionName(cellAt(35.68, 139.76, 6))).to.equal('PA01-ALPHA-12');
      expect(regions.regionName(cellAt(40.7, -74, 6))).to.equal('AM01-LIMA-01');
      expect(regions.regionName(cellAt(0, 179.9, 6))).to.equal('PA08-JULIET-15');
      expect(regions.regionName(cellAt(-80, 10, 6))).to.equal('ST10-JULIET-14');
    });

    it('names a level 4 cell without the number', () => {
      expect(regions.regionName(cellAt(-33.86, 151.2, 4))).to.equal('PA03-ROMEO');
    });

    it('names the cell at a position', () => {
      expect(regions.getNameFromLatLng({ lat: 51.5, lng: -0.12 })).to.equal('NR02-JULIET-11');
    });
  });

  describe('parseName', () => {
    it('takes spaces, dashes, leading zeroes and any case', () => {
      expect(regions.parseName('st 01 alpha 3').slice(0, 5)).to.deep.equal(['st01alpha3', 'ST', '01', 'ALPHA', '3']);
      expect(regions.parseName('NR02-JULIET-11').slice(0, 5)).to.deep.equal(['NR02-JULIET-11', 'NR', '02', 'JULIET', '11']);
    });

    it('takes the face and number left out from the region at the map center', () => {
      expect(regions.parseName('kilo 3').slice(0, 5)).to.deep.equal(['kilo3', 'PA', '01', 'KILO', '3']);
      expect(regions.parseName('05 kilo').slice(0, 5)).to.deep.equal(['05kilo', 'PA', '05', 'KILO', undefined]);
    });

    it('gives null for what is not a region name', () => {
      expect(regions.parseName('xx')).to.be.null;
      expect(regions.parseName('NR17-KILO-07')).to.be.null;
      expect(regions.parseName('NR02-KILO-16')).to.be.null;
    });
  });

  describe('cells from names', () => {
    it('finds a scoring cell, and names it back', () => {
      expect(regions.getCellFromName('NR02-KILO-07').toString()).to.equal('F2ij[5,38]@6');
      expect(regions.regionName(regions.getCellFromName('NR02-KILO-07'))).to.equal('NR02-KILO-07');
      expect(regions.getCellFromName('AS15-BRAVO-00').toString()).to.equal('F1ij[7,59]@6');
      expect(regions.getCellFromName('am 9 echo 12').toString()).to.equal('F4ij[34,16]@6');
    });

    it('gives no cell for a group of 16 or a wrong name', () => {
      expect(regions.getCellFromName('PA01-ALPHA')).to.be.undefined;
      expect(regions.getCellFromName('xx')).to.be.undefined;
    });

    it('finds the level 4 cell of a group from a match', () => {
      const cell = regions.getCellFromMatch(regions.parseName('PA03-SIERRA'));
      expect(cell.toString()).to.equal('F3ij[15,2]@4');
      expect(regions.regionName(cell)).to.equal('PA03-SIERRA');
    });
  });

  describe('search', () => {
    let results;
    const query = (term) => ({ term, addResult: (result) => results.push(result) });

    beforeEach(() => {
      results = [];
      L.geodesicPolygon = sinon.stub().callsFake((corners, options) => ({ corners, options }));
      L.LatLngBounds = function (corners) {
        this.corners = corners;
      };
    });

    afterEach(() => {
      delete L.geodesicPolygon;
      delete L.LatLngBounds;
    });

    it('adds a result for each name of the list', () => {
      regions.search(query('NR02-KILO-07; PA03-SIERRA'));

      expect(results.map((r) => [r.title, r.description])).to.deep.equal([
        ['NR02-KILO-07', 'Regional score cell'],
        ['PA03-SIERRA', 'Regional score cells (cluster of 16 cells)'],
      ]);
      expect(results[0].icon.startsWith('data:image/svg+xml;base64,')).to.be.true;
      expect(results[0].layer.corners).to.have.length(4);
      expect(results[0].layer.options).to.deep.equal({ fill: false, color: 'red', interactive: false });
      expect(results[0].bounds.corners).to.deep.equal(results[0].layer.corners);
    });

    it('adds nothing when a term of the list is not a name', () => {
      regions.search(query('NR02-KILO-07, something'));
      expect(results).to.be.empty;
    });
  });
});
