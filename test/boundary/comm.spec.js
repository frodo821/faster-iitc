import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of COMM and the chat panel, as plugins see them: IITC.comm, its stock channels, the data the
 * `<channel>ChatDataAvailable` and `commDataAvailable` hooks carry, the `nicknameClicked` hook, and the
 * legacy `window.chat`. Baseline: upstream (see ./deviations.js).
 */

before(async () => {
  await import('../../core/code/hooks.js');
  await import('../../core/code/utils.js');
  await import('../../core/code/chat.js');
  await import('../../core/code/comm.js');
  await import('../../core/code/comm_declarative_message_filter.js');
});

// a raw message of the getPlexts result: [guid, time, {plext}]
const plext = (guid, time, plextType, categories, markup, team = 'RESISTANCE') => [guid, time, { plext: { plextType, team, categories, markup, text: '' } }];

const playerMsg = (guid, time, nick, text) =>
  plext(guid, time, 'PLAYER_GENERATED', 1, [
    ['SENDER', { plain: `${nick}: `, team: 'RESISTANCE' }],
    ['TEXT', { plain: text }],
  ]);

const systemMsg = (guid, time) =>
  plext(
    guid,
    time,
    'SYSTEM_BROADCAST',
    1,
    [
      ['PLAYER', { plain: 'agent', team: 'ENLIGHTENED' }],
      ['TEXT', { plain: ' captured ' }],
      ['PORTAL', { name: 'Fountain', address: 'Main St', latE6: 1000000, lngE6: 2000000, team: 'ENLIGHTENED', plain: 'Fountain' }],
    ],
    'ENLIGHTENED'
  );

describe('boundary: IITC.comm', () => {
  const bounds = {
    pad: () => bounds,
    contains: () => true,
    getNorthEast: () => ({ lat: 1, lng: 2 }),
    getSouthWest: () => ({ lat: -3, lng: -4 }),
    toBBoxString: () => '-4,-3,2,1',
  };
  let saved;
  let fired;

  beforeEach(() => {
    saved = {
      channelsData: { ...IITC.comm._channelsData },
      clampLatLngBounds: window.clampLatLngBounds,
      getBounds: window.map.getBounds,
      failedRequestCount: window.failedRequestCount,
      portal: IITC.portal,
    };
    for (const id of Object.keys(IITC.comm._channelsData)) delete IITC.comm._channelsData[id];
    window.clampLatLngBounds = (b) => b;
    window.map.getBounds = () => bounds;
    IITC.portal = { display: { makePermalink: () => 'https://intel.ingress.com/?pll=1,2' } };
    fired = [];
    sinon.stub(window, 'runHooks').callsFake((event, data) => {
      fired.push([event, data]);
      return true;
    });
    // the channels are not shown here: nothing to render into
    sinon.stub(IITC.comm, 'renderChannel').callsFake((channel) => fired.push(['render', channel]));
  });

  afterEach(() => {
    sinon.restore();
    for (const id of Object.keys(IITC.comm._channelsData)) delete IITC.comm._channelsData[id];
    Object.assign(IITC.comm._channelsData, saved.channelsData);
    window.clampLatLngBounds = saved.clampLatLngBounds;
    window.map.getBounds = saved.getBounds;
    window.failedRequestCount = saved.failedRequestCount;
    IITC.portal = saved.portal;
  });

  const answer = (data) => sinon.stub(window, 'postAjax').callsFake((action, post, success) => success(data));

  it('keeps the functions, lists and templates plugins read and replace', () => {
    const functions = [
      'sendChatMessage',
      'parseMsgData',
      'getLatLngForSendingMessage',
      'renderMsgRow',
      'renderDivider',
      'renderTimeCell',
      'renderNickCell',
      'renderMsgCell',
      'renderMarkup',
      'transformMessage',
      'renderMarkupEntity',
      'renderPlayer',
      'renderFactionEnt',
      'renderPortal',
      'renderText',
      'getChatPortalName',
      'requestChannel',
      'renderChannel',
      'renderData',
      '_genPostData',
      '_updateOldNewHash',
      '_writeDataToHash',
    ];
    for (const name of functions) expect(IITC.comm[name], name).to.be.a('function');
    for (const name of ['portalTemplate', 'timeCellTemplate', 'nickCellTemplate', 'msgCellTemplate', 'msgRowTemplate', 'dividerTemplate']) {
      expect(IITC.comm[name], name).to.be.a('string');
    }
    expect(IITC.comm.portalNameTransformations).to.be.an('array');
    expect(IITC.comm.messageTransformFunctions).to.be.an('array');
    expect(IITC.comm._channelsData).to.be.an('object');
    expect(IITC.comm.declarativeMessageFilter.addRule).to.be.a('function');
  });

  it('describes the stock channels all, faction and alerts', () => {
    const channels = IITC.comm.channels;
    expect(channels.map((c) => c.id)).to.deep.equal(['all', 'faction', 'alerts']);
    expect(channels.map((c) => c.name)).to.deep.equal(['All', 'Faction', 'Alerts']);
    expect(channels.map((c) => c.inputPrompt)).to.deep.equal(['broadcast:', 'tell faction:', 'tell Jarvis:']);
    expect(channels.map((c) => c.inputClass)).to.deep.equal(['public', 'faction', 'alerts']);
    expect(channels.map((c) => !!c.localBounds)).to.deep.equal([true, true, false]);
    for (const channel of channels) {
      expect(channel.request).to.be.a('function');
      expect(channel.render).to.be.a('function');
      expect(channel.sendMessage).to.be.a('function');
    }
    expect(channels[0].sendMessage).to.equal(channels[1].sendMessage);
  });

  for (const [channel, hook] of [
    ['all', 'publicChatDataAvailable'],
    ['faction', 'factionChatDataAvailable'],
    ['alerts', 'alertsChatDataAvailable'],
  ]) {
    it(`gives ${hook}, then commDataAvailable, the raw response and the processed messages of ${channel}`, () => {
      const raw = { result: [playerMsg('g2', 2000, 'bob', 'hi'), systemMsg('g1', 1000)] };
      const postAjax = answer(raw);

      IITC.comm.requestChannel(channel, false);

      expect(postAjax.firstCall.args[0]).to.equal('getPlexts');
      expect(postAjax.firstCall.args[1]).to.include({ tab: channel, minTimestampMs: -1, maxTimestampMs: -1 });
      expect(fired.map(([name]) => name)).to.deep.equal([hook, 'commDataAvailable', 'render']);

      const [, data] = fired[0];
      expect(Object.keys(data)).to.deep.equal(['raw', 'result', 'processed']);
      expect(data.raw).to.equal(raw);
      expect(data.result).to.equal(raw.result);
      expect(data.processed).to.equal(IITC.comm._channelsData[channel].data);

      const [, generic] = fired[1];
      expect(Object.keys(generic)).to.deep.equal(['channel', 'raw', 'result', 'processed']);
      expect(generic.channel).to.equal(channel);
      expect(generic.raw).to.equal(raw);
      expect(generic.processed).to.equal(data.processed);

      expect(Object.keys(data.processed)).to.have.members(['g1', 'g2']);
      expect(IITC.comm._channelsData[channel].guids).to.deep.equal(['g1', 'g2']);
    });
  }

  it('keeps each processed message as [time, auto, row HTML, nickname, parsed data]', () => {
    answer({ result: [playerMsg('g2', 2000, 'bob', 'hi'), systemMsg('g1', 1000)] });
    IITC.comm.requestChannel('all', false);
    const { data } = IITC.comm._channelsData.all;

    const [time, auto, html, nick, parsed] = data.g2;
    expect(data.g2).to.have.length(5);
    expect(time).to.equal(2000);
    expect(auto).to.equal(false);
    expect(html)
      .to.be.a('string')
      .and.match(/^<tr data-guid="g2" class="public">/);
    expect(nick).to.equal('bob');
    expect(Object.keys(parsed)).to.deep.equal([
      'guid',
      'time',
      'public',
      'secure',
      'alert',
      'msgToPlayer',
      'type',
      'narrowcast',
      'auto',
      'team',
      'player',
      'markup',
    ]);
    expect(parsed).to.deep.include({
      guid: 'g2',
      time: 2000,
      public: true,
      secure: false,
      alert: false,
      type: 'PLAYER_GENERATED',
      auto: false,
      team: window.TEAM_RES,
    });
    expect(parsed.player).to.deep.equal({ name: 'bob', team: window.TEAM_RES });

    const system = data.g1;
    expect(system[1]).to.equal(true);
    expect(system[3]).to.equal('agent');
    expect(system[4].player).to.deep.equal({ name: 'agent', team: window.TEAM_ENL });
    expect(system[4].markup[2][1]).to.include({ name: 'Fountain', latE6: 1000000 });
  });

  it('builds the stored row with the render functions as plugins replaced them', () => {
    const renderMsgRow = sinon.stub(IITC.comm, 'renderMsgRow').returns('<tr>replaced</tr>');
    answer({ result: [playerMsg('g1', 1000, 'bob', 'hi')] });
    IITC.comm.requestChannel('faction', false);
    expect(renderMsgRow.calledOnce).to.be.true;
    expect(renderMsgRow.firstCall.args[0].guid).to.equal('g1');
    expect(IITC.comm._channelsData.faction.data.g1[2]).to.equal('<tr>replaced</tr>');
  });

  it('does not process a message again, nor fire the hooks when nothing came', () => {
    answer({ result: [playerMsg('g1', 1000, 'bob', 'hi')] });
    IITC.comm.requestChannel('all', false);
    const first = IITC.comm._channelsData.all.data.g1;
    sinon.restore();
    sinon.stub(window, 'runHooks').callsFake((event, data) => fired.push([event, data]));
    sinon.stub(IITC.comm, 'renderChannel');
    fired = [];

    answer({ result: [playerMsg('g1', 1000, 'bob', 'hi')] });
    IITC.comm.requestChannel('all', false);
    expect(IITC.comm._channelsData.all.data.g1).to.equal(first);
    expect(IITC.comm._channelsData.all.guids).to.deep.equal(['g1']);

    window.postAjax.restore();
    fired = [];
    answer({ result: [] });
    IITC.comm.requestChannel('all', false);
    expect(fired).to.deep.equal([]);
  });

  it('counts a failed response and fires no hook', () => {
    window.failedRequestCount = 0;
    answer({ error: 'x' });
    IITC.comm.requestChannel('all', false);
    expect(window.failedRequestCount).to.equal(1);
    expect(fired).to.deep.equal([]);
  });

  it('asks again once when the request fails, and not when it was aborted', () => {
    const postAjax = sinon.stub(window, 'postAjax');
    IITC.comm.requestChannel('alerts', true);
    expect(postAjax.callCount).to.equal(1);
    postAjax.firstCall.args[3]({}, 'error');
    expect(postAjax.callCount).to.equal(2);
    expect(postAjax.secondCall.args[1].tab).to.equal('alerts');
    // a failing retry gives up, and lets the next request through
    postAjax.secondCall.args[3]({}, 'error');
    expect(postAjax.callCount).to.equal(2);
    IITC.comm.requestChannel('alerts', false);
    expect(postAjax.callCount).to.equal(3);
    postAjax.thirdCall.args[3]({}, 'abort');
    expect(postAjax.callCount).to.equal(3);
  });

  it('asks for older messages from the oldest one known, and newer ones from the newest', () => {
    answer({ result: [playerMsg('g2', 2000, 'bob', 'hi'), playerMsg('g1', 1000, 'bob', 'yo')] });
    IITC.comm.requestChannel('all', false);
    window.postAjax.restore();

    const postAjax = sinon.stub(window, 'postAjax');
    IITC.comm.requestChannel('all', true);
    expect(postAjax.firstCall.args[1]).to.include({ maxTimestampMs: 1000, plextContinuationGuid: 'g1', minTimestampMs: -1 });
    postAjax.firstCall.args[2]({ result: [] });

    IITC.comm.requestChannel('all', false);
    expect(postAjax.secondCall.args[1]).to.include({ minTimestampMs: 2000, plextContinuationGuid: 'g2', ascendingTimestampOrder: true });
    postAjax.secondCall.args[2]({ result: [] });
  });

  it('sends a message to all or faction at the map centre', () => {
    const postAjax = sinon.stub(window, 'postAjax');
    sinon.stub(window.map, 'getCenter').returns({ lat: 1.5, lng: -2.25 });
    IITC.comm.channels[1].sendMessage('faction', 'hello');
    expect(postAjax.firstCall.args[0]).to.equal('sendPlext');
    expect(postAjax.firstCall.args[1]).to.deep.equal({ message: 'hello', latE6: 1500000, lngE6: -2250000, tab: 'faction' });
  });
});

describe('boundary: IITC.chat', () => {
  afterEach(() => sinon.restore());

  it('is reachable as window.chat, which also gives the functions moved to IITC.comm', () => {
    expect(window.chat.addChannel).to.equal(IITC.chat.addChannel);
    expect(window.chat.renderMsgRow).to.equal(IITC.comm.renderMsgRow);
    expect(window.chat.genPostData).to.equal(IITC.comm._genPostData);
  });

  it('keeps the functions plugins call', () => {
    for (const name of [
      'addNickname',
      'nicknameClicked',
      'channelState',
      'getActive',
      'getChannelDesc',
      'backgroundChannelData',
      'request',
      'needMoreMessages',
      'chooseTab',
      'toggle',
      'show',
      'chooser',
      'keepScrollPosition',
      'addChannel',
      'setupTabs',
      'setup',
      'setupTime',
      'handleTabCompletion',
      'postMsg',
      'setupPosting',
      'renderMsg',
      'tabToChannel',
    ]) {
      expect(IITC.chat[name], name).to.be.a('function');
    }
    expect(IITC.chat.channels).to.be.an('array');
    expect(IITC.chat.channelTabTemplate).to.be.a('string');
    expect(IITC.chat.channelContainerTemplate).to.be.a('string');
  });

  it('gives nicknameClicked the event and the nickname without @', () => {
    const runHooks = sinon.stub(window, 'runHooks').returns(false);
    const event = { preventDefault: sinon.spy(), stopPropagation: sinon.spy() };
    expect(IITC.chat.nicknameClicked(event, '@agent')).to.equal(false);
    expect(runHooks.calledOnceWith('nicknameClicked')).to.be.true;
    expect(runHooks.firstCall.args[1]).to.deep.equal({ event, nickname: 'agent' });
    expect(event.preventDefault.calledOnce).to.be.true;
    expect(event.stopPropagation.calledOnce).to.be.true;
  });

  it('keeps the channel flags in jQuery .data() of the channel element too', () => {
    const el = document.createElement('div');
    IITC.chat.channelState(el).needsClearing = true;
    expect($(el).data('needsClearing')).to.equal(true);
    $(el).data('needsScrollTop', 42);
    expect(IITC.chat.channelState(el).needsScrollTop).to.equal(42);
  });
});
