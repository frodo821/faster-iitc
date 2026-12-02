import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of the global score: window.updateGameScore, what it asks of window.postAjax, and what it puts in
 * #gamestat. Baseline: upstream (see ./deviations.js).
 */

let updateGameScore;

before(async () => {
  await import('../../core/code/utils.js');
  const before = window.updateGameScore;
  await import('../../core/code/game_status.js');
  updateGameScore = window.updateGameScore;
  window.updateGameScore = before;
});

describe('boundary: window.updateGameScore', () => {
  let saved;
  let clock;
  let gamestat;

  beforeEach(() => {
    saved = {
      updateGameScore: window.updateGameScore,
      postAjax: window.postAjax,
      setTimeout: window.setTimeout,
      PLAYER: window.PLAYER,
      REFRESH_GAME_SCORE: window.REFRESH_GAME_SCORE,
    };
    window.updateGameScore = updateGameScore;
    window.postAjax = sinon.spy();
    window.setTimeout = sinon.spy();
    window.REFRESH_GAME_SCORE = 15 * 60;
    clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    gamestat = document.createElement('div');
    gamestat.id = 'gamestat';
    document.body.append(gamestat);
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
    gamestat.remove();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete window[key];
      else window[key] = value;
    }
  });

  it('asks the server for the score on a timer, with itself as the callback', () => {
    expect(window.updateGameScore()).to.be.undefined;
    expect(window.postAjax.called).to.be.false;
    clock.tick(1);
    expect(window.postAjax.calledOnceWith('getGameScore', {}, window.updateGameScore)).to.be.true;
    expect(window.setTimeout.called).to.be.false;
  });

  it('shows the score of the own faction first, as an Enlightened agent', () => {
    window.PLAYER = { ...window.PLAYER, team: 'ENLIGHTENED' };
    window.updateGameScore({ result: ['3000', '1000'] });
    expect(gamestat.innerHTML).to.equal(
      '<span class="enl" style="width:75%;text-align: right;">75%</span><span class="res" style="width:25%;text-align: left;">25%</span>'
    );
    expect(gamestat.getAttribute('data-popover')).to.equal('Enlightened:\t3 000 MindUnits\nResistance:\t1 000 MindUnits');
  });

  it('shows the score of the own faction first, as a Resistance agent', () => {
    window.PLAYER = { ...window.PLAYER, team: 'RESISTANCE' };
    window.updateGameScore({ result: ['3000', '1000'] });
    expect(gamestat.innerHTML).to.equal(
      '<span class="res" style="width:25%;text-align: right;">25%</span><span class="enl" style="width:75%;text-align: left;">75%</span>'
    );
    expect(gamestat.getAttribute('data-popover')).to.equal('Resistance:\t1 000 MindUnits\nEnlightened:\t3 000 MindUnits');
  });

  it('asks for the score again on a click, once', () => {
    window.updateGameScore({ result: ['3000', '1000'] });
    gamestat.click();
    gamestat.click();
    clock.tick(1);
    expect(window.postAjax.calledOnceWith('getGameScore', {}, window.updateGameScore)).to.be.true;
  });

  it('sets window.setTimeout with the string of its name, after a score or a failure', () => {
    window.updateGameScore({ result: ['1', '1'] });
    expect(window.setTimeout.calledOnceWith('window.updateGameScore', 15 * 60 * 1000)).to.be.true;

    const warn = sinon.spy(globalThis.log, 'warn');
    const before = gamestat.innerHTML;
    window.updateGameScore({ error: 'nope' });
    expect(warn.calledWith('game score failed to load: nope')).to.be.true;
    window.updateGameScore({});
    expect(warn.calledWith('game score failed to load - unknown reason')).to.be.true;
    expect(gamestat.innerHTML).to.equal(before);
    expect(window.setTimeout.callCount).to.equal(3);
  });
});
