import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import { runPlugin, highlightersOf, fakePortal } from './_run-plugin.js';

/* global IITC */

describe('highlight-moved-portals', () => {
  const highlight = highlightersOf(runPlugin('highlight-moved-portals').setup)['Moved portals'];
  const movedPortals = window.plugin.portalHighlighterMovedPortals;
  const portalNamespace = IITC.portal;
  const links = window.links;

  beforeEach(() => {
    window.links = {
      in1: { options: { data: { dLatE6: 1000000, dLngE6: 2000000, oLatE6: 5, oLngE6: 5 } } },
      out1: { options: { data: { oLatE6: 1000000, oLngE6: 2000000, dLatE6: 5, dLngE6: 5 } } },
      movedIn: { options: { data: { dLatE6: 1000001, dLngE6: 2000000 } } },
      movedOut: { options: { data: { oLatE6: 1000000, oLngE6: 2000002 } } },
    };
  });
  afterEach(() => {
    window.links = links;
    IITC.portal = portalNamespace;
  });

  const styleOf = (linkGuids) => {
    IITC.portal = { getLinks: (guid) => (guid === 'p' ? linkGuids : { in: [], out: [] }) };
    const portal = fakePortal({ guid: 'p', data: { latE6: 1000000, lngE6: 2000000 } });
    highlight({ portal });
    return portal.setStyle.args;
  };

  it('is shared on window.plugin', () => {
    expect(movedPortals.highlightMovedPortals).to.equal(highlight);
  });

  it('leaves portals whose links end where they are', () => {
    expect(styleOf({ in: ['in1'], out: ['out1'] })).to.deep.equal([]);
    expect(styleOf({ in: [], out: [] })).to.deep.equal([]);
  });

  it('marks portals a link in or out ends elsewhere for', () => {
    expect(styleOf({ in: ['in1', 'movedIn'], out: ['out1'] })).to.deep.equal([[movedPortals.styles]]);
    expect(styleOf({ in: ['in1'], out: ['movedOut'] })).to.deep.equal([[{ fillOpacity: 1, fillColor: '#FF0000' }]]);
  });
});
