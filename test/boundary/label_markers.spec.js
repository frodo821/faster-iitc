import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import { realLeaflet, createMap, addLabelCss } from './_leaflet.js';
import { expected } from './deviations.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the text label markers of plugins (Portal Names, Portal Levels): `L.Marker`s with an `L.DivIcon`
 * of plain text, not interactive, in a layer group the layer chooser toggles. What the plugins do with them must
 * keep working when the fork draws them with WebGL instead of as elements.
 * Baseline: upstream (see ./deviations.js).
 */

const { L, window: win } = realLeaflet();

// as the plugins style their labels
addLabelCss(win);

const variants = [{ name: 'Leaflet markers (upstream)', labels: false }];
{
  const stubL = globalThis.L;
  globalThis.L = L;
  globalThis.IITC.map ||= {};
  try {
    await import('../../core/code/map_labels_gl.js');
  } catch {
    // upstream: no such file
  } finally {
    globalThis.L = stubL;
  }
  // kept here: other specs replace IITC.map when they load core/code/map.js
  const { GLLabelLayer } = IITC.map;
  if (GLLabelLayer) variants.push({ name: 'IITC.map.GLLabelLayer', labels: true, GLLabelLayer });
}

const PORTAL = [36.1, 140.1];

for (const { name, labels, GLLabelLayer } of variants) {
  describe(`boundary: label markers, ${name}`, () => {
    let stubL;
    let map;
    let group;

    before(() => {
      stubL = globalThis.L;
      globalThis.L = L;
      if (GLLabelLayer) GLLabelLayer.install();
    });
    after(() => {
      globalThis.L = stubL;
    });

    beforeEach(() => {
      map = createMap(L, win);
      if (labels) IITC.map.labels = new GLLabelLayer().addTo(map);
      group = L.layerGroup().addTo(map);
    });
    afterEach(() => {
      map.remove();
      if (labels) IITC.map.labels = undefined;
    });

    // as portal-names.js and portal-level-numbers.js make them
    const nameLabel = (title, options) =>
      new L.Marker(PORTAL, {
        icon: new L.DivIcon({ className: 'plugin-portal-names', iconAnchor: [40, 0], iconSize: [80, 23], html: title }),
        guid: 'g',
        interactive: false,
        ...options,
      });
    const levelLabel = (level) =>
      new L.Marker(PORTAL, {
        icon: new L.DivIcon({ className: 'plugin-portal-level-numbers', iconSize: [12, 12], html: level }),
        guid: 'g',
        interactive: false,
      });

    it('is on the map while in a group on the map, with add and remove events', () => {
      const label = nameLabel('Portal');
      const events = [];
      label.on('add remove', (e) => events.push(e.type));
      label.addTo(group);
      expect(map.hasLayer(label) && group.hasLayer(label)).to.be.true;
      group.removeLayer(label);
      expect(map.hasLayer(label)).to.be.false;
      expect(events).to.deep.equal(['add', 'remove']);
    });

    it('leaves the map with its group, as the layer chooser removes it, and comes back with it', () => {
      const label = levelLabel(8).addTo(group);
      map.removeLayer(group);
      expect(map.hasLayer(label)).to.be.false;
      map.addLayer(group);
      expect(map.hasLayer(label)).to.be.true;
    });

    it('moves with setLatLng, firing move', () => {
      const label = nameLabel('Portal').addTo(group);
      const moves = [];
      label.on('move', (e) => moves.push(e.latlng));
      label.setLatLng([36.2, 140.2]);
      expect(label.getLatLng().equals(L.latLng(36.2, 140.2))).to.be.true;
      expect(moves).to.have.length(1);
    });

    it('takes the marker methods plugins call while it is shown', () => {
      const label = nameLabel('Portal').addTo(group);
      expect(() => {
        label.setOpacity(0.5);
        label.setZIndexOffset(100);
        label.update();
        label.setIcon(new L.DivIcon({ className: 'plugin-portal-names', iconSize: [80, 23], html: 'Other' }));
        map.setZoom(17, { animate: false });
      }).to.not.throw();
      expect(label.getIcon().options.html).to.equal('Other');
      expect(map.hasLayer(label)).to.be.true;
    });

    it('has an element, unless the fork draws it with WebGL', () => {
      const label = nameLabel('Portal').addTo(group);
      expect(Boolean(label.getElement())).to.equal(labels ? expected('labelMarkerElement') : true);
    });

    it('keeps the element of other markers: other classes, interactive markers, and html with markup', () => {
      const others = [
        new L.Marker(PORTAL, { icon: new L.DivIcon({ className: 'plugin-other', html: 'x' }), interactive: false }),
        nameLabel('Portal', { interactive: true }),
        nameLabel('<b>Portal</b>'),
      ];
      for (const marker of others) {
        marker.addTo(group);
        expect(marker.getElement(), marker.options.icon.options.html).to.exist;
        expect(marker.getElement().parentNode).to.equal(map.getPane('markerPane'));
      }
    });
  });
}
