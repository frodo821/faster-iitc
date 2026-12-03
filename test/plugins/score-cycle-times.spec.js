import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin } from './_run-plugin.js';

describe('score-cycle-times', () => {
  const HOUR = 60 * 60 * 1000;
  const CHECKPOINT = 5 * HOUR;
  const CYCLE = 35 * CHECKPOINT;
  // two hours into the third checkpoint of a cycle
  const now = 1000 * CYCLE + 2 * CHECKPOINT + 2 * HOUR;
  let clock, sidebar, times;

  // per test: a root hook of another spec restores sinon after each
  beforeEach(() => {
    clock = sinon.useFakeTimers({ now });
    sidebar = document.createElement('div');
    sidebar.id = 'sidebar';
    document.body.append(sidebar);
    runPlugin('score-cycle-times').setup();
    times = window.plugin.scoreCycleTimes;
  });

  afterEach(() => {
    clock.restore();
    sidebar.remove();
  });

  const rows = () => [...sidebar.querySelectorAll('#score_cycle_times_display tr')].map((tr) => [...tr.children].map((td) => td.textContent));
  const format = (time) => new Date(time).toLocaleString(times.locale, times.dateTimeFormat);

  it('shows the times of the cycle and of the checkpoints around now, in the sidebar', () => {
    expect(times.CHECKPOINT).to.equal(CHECKPOINT);
    expect(times.CYCLE).to.equal(CYCLE);
    expect(rows()).to.deep.equal([
      ['Cycle start', format(1000 * CYCLE)],
      ['Previous checkpoint', format(1000 * CYCLE + 2 * CHECKPOINT)],
      ['Next checkpoint', format(1000 * CYCLE + 3 * CHECKPOINT)],
      ['Cycle end', format(1001 * CYCLE)],
    ]);
    expect(times.formatRow('a', 0)).to.equal(`<tr><td>a</td><td>${format(0)}</td></tr>`);
    const style = [...document.head.querySelectorAll('style')].at(-1);
    expect(style.textContent).to.equal('#score_cycle_times_display { color: #ffce00; }');
  });

  it('updates at the next checkpoint', () => {
    clock.tick(3 * HOUR - 1);
    expect(rows()[1][1]).to.equal(format(1000 * CYCLE + 2 * CHECKPOINT));
    clock.tick(1);
    expect(rows()[1][1]).to.equal(format(1000 * CYCLE + 3 * CHECKPOINT));
    expect(rows()[2][1]).to.equal(format(1000 * CYCLE + 4 * CHECKPOINT));
  });
});
