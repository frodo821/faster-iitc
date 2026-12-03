import { describe, it, before, afterEach } from 'mocha';
import { expect } from 'chai';
import { runPlugin } from './_run-plugin.js';

describe('reso-energy-pct', () => {
  let box;

  before(() => runPlugin('reso-energy-pct'));
  afterEach(() => box.remove());

  it('writes the energy percentage of each resonator on its meter', () => {
    box = document.createElement('div');
    box.innerHTML =
      '<div data-popover="energy:\t1000 / 3000 (33%)"><span class="meter-level"> L5 </span></div>' +
      '<div data-popover="unknown"><span class="meter-level"><b>x</b></span></div>';
    document.body.append(box);

    window.plugin.resoEnergyPctInPortalDetail.updateMeter();

    const [first, second] = box.querySelectorAll('span.meter-level');
    expect(first.innerHTML).to.equal(' L5 <div style="position:absolute;right:0;top:0">33%</div>');
    expect(second.innerHTML).to.equal('<b>x</b>');
    [first, second].forEach((span) => {
      expect(span.style.wordSpacing).to.equal('-1px');
      expect(span.style.textAlign).to.equal('left');
      expect(span.style.fontSize).to.equal('90%');
      expect(span.style.paddingLeft).to.equal('2px');
    });
  });
});
