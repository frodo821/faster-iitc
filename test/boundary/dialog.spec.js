import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { readFileSync } from 'node:fs';
import { expected } from './deviations.js';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of window.dialog and window.alert: the jQuery UI dialog plugins get back and drive with
 * `.dialog('close')`, `.dialog('option', …)` and `.dialog('widget')`, the DOM they find in it, its ids and classes,
 * the callbacks of the options and the jQuery UI events, and the bookkeeping in DIALOGS, DIALOG_COUNT, DIALOG_FOCUS.
 * Baseline: upstream (see ./deviations.js).
 */

// HTML as the DOM gives it back once parsed
const asParsed = (html) => $('<div>').html(html).html();

const NAMES = ['dialog', 'alert', 'setupDialogs', 'DIALOG_ID', 'DIALOGS', 'DIALOG_COUNT', 'DIALOG_FOCUS', 'DIALOG_SLIDE_DURATION'];

describe('boundary: window.dialog', () => {
  // what the other specs see on window, and of jQuery before jQuery UI joins it
  let outside;
  let jQueryKeys;
  let fnKeys;
  let api;

  before(async () => {
    outside = Object.fromEntries(NAMES.map((name) => [name, window[name]]));
    jQueryKeys = Object.getOwnPropertyDescriptors($);
    fnKeys = Object.getOwnPropertyDescriptors($.fn);

    // jQuery UI as the build includes it, on the jQuery of the specs
    const source = readFileSync(new URL('../../core/external/jquery-ui-1.14.2.min.js', import.meta.url), 'utf8');
    new Function('jQuery', 'window', 'define', source)($, document.defaultView, undefined);
    // the slides of collapse and expand end at once
    $.fx.off = true;

    await import('../../core/code/utils.js');
    await import('../../core/code/dialog.js');
    api = Object.fromEntries(NAMES.slice(0, 3).map((name) => [name, window[name]]));
  });

  after(() => {
    // jQuery UI has its own $.fn.tooltip, which popover replaces; the other specs get jQuery back as it was
    for (const [target, saved] of [
      [$, jQueryKeys],
      [$.fn, fnKeys],
    ]) {
      for (const key of Object.keys(target)) if (!(key in saved)) delete target[key];
      Object.defineProperties(target, saved);
    }
    $.fx.off = false;
    Object.assign(window, outside);
  });

  beforeEach(() => {
    Object.assign(window, api);
    window.setupDialogs();
  });

  afterEach(() => {
    sinon.restore();
    $('.ui-dialog-content').each(function () {
      if ($(this).dialog('instance')) $(this).dialog('close');
    });
    $('.ui-dialog, .ui-widget-overlay, [id^="dialog-"]').remove();
  });

  it('offers its functions with the same arity', () => {
    expect(window.dialog.length).to.equal(1);
    expect(window.alert.length).to.equal(3);
    expect(window.setupDialogs.length).to.equal(0);
  });

  it('starts the bookkeeping empty in setupDialogs', () => {
    window.DIALOG_ID = 5;
    window.DIALOG_COUNT = 2;
    window.DIALOGS = { x: 1 };
    window.DIALOG_FOCUS = {};
    window.setupDialogs();
    expect(window.DIALOG_ID).to.equal(0);
    expect(window.DIALOGS).to.deep.equal({});
    expect(window.DIALOG_COUNT).to.equal(0);
    expect(window.DIALOG_FOCUS).to.be.null;
  });

  describe('the dialog it returns', () => {
    it('is the jQuery UI dialog of a div named after the id, open in the body', () => {
      const box = window.dialog({ id: 'plugin', html: '<p class="inside">hello</p>', title: 'Title' });
      expect(box).to.be.instanceOf($);
      expect(box.length).to.equal(1);
      expect(box[0].tagName).to.equal('DIV');
      expect(box.attr('id')).to.equal('dialog-plugin');
      expect(box.dialog('isOpen')).to.be.true;
      expect(box.hasClass('ui-dialog-content')).to.be.true;
      expect(box.find('.inside').text()).to.equal('hello');
      expect(box.dialog('option', 'title')).to.equal('Title');
      expect(box.data('id')).to.equal('dialog-plugin');
      expect(box.data('jqID')).to.equal('#dialog-plugin');
      const widget = box.dialog('widget');
      expect(widget.hasClass('ui-dialog')).to.be.true;
      expect(widget.parent()[0] === document.body).to.be.true;
      expect(widget.find('.ui-dialog-title').text()).to.equal('Title');
    });

    it('numbers dialogs without an id', () => {
      const first = window.dialog({ html: 'a' });
      const second = window.dialog({ html: 'b' });
      expect(first.attr('id')).to.equal('dialog-anon-0');
      expect(second.attr('id')).to.equal('dialog-anon-1');
      expect(window.DIALOG_ID).to.equal(2);
    });

    it('lays out text as textToTable does, and takes html as it is', () => {
      const text = window.dialog({ text: 'a\tb\nc' });
      expect(text.html()).to.equal(asParsed(window.convertTextToTableMagic('a\tb\nc')));
      const html = window.dialog({ html: '<b>bold</b>', text: '' });
      expect(html.html()).to.equal('<b>bold</b>');
    });

    it('logs and shows an empty table without text or html', () => {
      const error = sinon.spy(globalThis.log, 'error');
      const box = window.dialog({ id: 'empty' });
      expect(error.calledWith('window.dialog: warning: no text in dialog')).to.be.true;
      expect(box.html()).to.equal(asParsed(window.convertTextToTableMagic('')));
    });

    it('keeps its count, its element in DIALOGS, and gives jQuery UI options through', () => {
      const box = window.dialog({ id: 'opts', html: 'x', width: 321, resizable: false });
      expect(window.DIALOGS['dialog-opts'] === box[0]).to.be.true;
      expect(window.DIALOG_COUNT).to.equal(1);
      expect(box.dialog('option', 'width')).to.equal(321);
      expect(box.dialog('option', 'resizable')).to.be.false;
      expect(box.dialog('option', 'closeText')).to.equal('');
      expect(box.dialog('option', 'autoOpen')).to.be.false;
      expect(box.dialog('option', 'draggable')).to.be.true;
    });

    it('sets the classes of the options and of dialogClass on the widget, and fills options.classes', () => {
      const options = { html: 'x', dialogClass: 'old-way', classes: { 'ui-dialog-content': 'my-content' } };
      const box = window.dialog(options);
      expect(box.dialog('widget').hasClass('old-way')).to.be.true;
      expect(box.hasClass('my-content')).to.be.true;
      expect(options.classes['ui-dialog']).to.equal('old-way');
      const newer = window.dialog({ html: 'x', classes: { 'ui-dialog': 'new-way' } });
      expect(newer.dialog('widget').hasClass('new-way')).to.be.true;
    });

    it('has an OK button that closes it, unless the buttons are given', () => {
      const box = window.dialog({ id: 'ok', html: 'x' });
      const buttons = box.dialog('widget').find('.ui-dialog-buttonpane button');
      expect(buttons.map((i, b) => $(b).text()).get()).to.deep.equal(['OK']);
      buttons.trigger('click');
      expect(box.dialog('instance')).to.be.undefined;
      expect(document.getElementById('dialog-ok')).to.be.null;

      const yes = sinon.spy();
      const own = window.dialog({ html: 'x', buttons: { Yes: yes } });
      const ownButtons = own.dialog('widget').find('.ui-dialog-buttonpane button');
      // $.extend deep merges the buttons with the default OK
      expect(ownButtons.map((i, b) => $(b).text()).get()).to.deep.equal(['OK', 'Yes']);
      ownButtons.eq(1).trigger('click');
      expect(yes.calledOn(own[0])).to.be.true;
    });

    it('marks the title, the close button without a title, and a collapse button before it', () => {
      const box = window.dialog({ html: 'x', title: 'T' });
      const titlebar = box.dialog('widget').find('.ui-dialog-titlebar');
      const title = titlebar.find('.ui-dialog-title');
      expect(title.hasClass('ui-dialog-title-active')).to.be.true;
      expect(title.hasClass('text-overflow-ellipsis')).to.be.true;
      const close = titlebar.find('.ui-dialog-titlebar-button-close');
      expect(close.length).to.equal(1);
      expect(close.hasClass('ui-dialog-titlebar-close')).to.be.true;
      expect(close.hasClass('ui-dialog-titlebar-button')).to.be.true;
      expect(close.attr('title')).to.be.undefined;
      const collapse = titlebar.find('.ui-dialog-titlebar-button-collapse');
      expect(collapse.length).to.equal(1);
      expect(collapse.hasClass('ui-dialog-titlebar-button-collapse-expanded')).to.be.true;
      expect(collapse.hasClass('ui-dialog-titlebar-close')).to.be.true;
      expect(titlebar.children()[0] === collapse[0]).to.be.true;
    });

    it('makes the widget snap, keep inside the window and not scroll while dragged', () => {
      const widget = window.dialog({ html: 'x' }).dialog('widget');
      expect(widget.draggable('option', 'snap')).to.be.true;
      expect(widget.draggable('option', 'scroll')).to.be.false;
      expect(widget.draggable('option', 'containment')).to.equal('window');
    });
  });

  describe('modal', () => {
    it('is named dialog-modal, cannot be dragged and has no collapse button', () => {
      const box = window.dialog({ id: 'ignored', html: 'x', modal: true, dialogClass: 'mine' });
      expect(box.attr('id')).to.equal('dialog-modal');
      expect(box.dialog('option', 'modal')).to.be.true;
      expect(box.dialog('option', 'draggable')).to.be.false;
      const widget = box.dialog('widget');
      expect(widget.hasClass('mine')).to.be.true;
      expect(widget.hasClass('ui-dialog-modal')).to.be.true;
      expect(widget.hasClass('ui-modal')).to.be.true;
      expect(widget.find('.ui-dialog-titlebar-button-collapse').length).to.equal(0);
      expect(widget.find('.ui-dialog-titlebar-button-close').length).to.equal(0);
      expect(widget.find('.ui-dialog-titlebar-close').hasClass('ui-dialog-titlebar-button')).to.be.true;
    });
  });

  describe('closing', () => {
    it('runs closeCallback on the element, fires dialogclose, and forgets and removes the dialog', () => {
      const closeCallback = sinon.spy();
      const box = window.dialog({ id: 'c', html: 'x', closeCallback });
      const onClose = sinon.spy();
      box.on('dialogclose', onClose);
      box.dialog('close');
      expect(closeCallback.calledOnce).to.be.true;
      expect(closeCallback.calledOn(box[0])).to.be.true;
      expect(onClose.calledOnce).to.be.true;
      expect(window.DIALOGS).to.not.have.property('dialog-c');
      expect(window.DIALOG_COUNT).to.equal(0);
      expect(box[0].isConnected).to.be.false;
      expect(document.querySelector('.ui-dialog')).to.be.null;
    });

    it('closes the dialog open with the same id first', () => {
      const closeCallback = sinon.spy();
      const first = window.dialog({ id: 'same', html: 'one', closeCallback });
      const second = window.dialog({ id: 'same', html: 'two' });
      expect(closeCallback.calledOnce).to.be.true;
      expect(first[0].isConnected).to.be.false;
      expect(document.querySelectorAll('#dialog-same').length).to.equal(1);
      expect(window.DIALOGS['dialog-same'] === second[0]).to.be.true;
      expect(window.DIALOG_COUNT).to.equal(1);
    });

    it('lets go of the focus of the dialog closed', () => {
      const box = window.dialog({ id: 'f', html: 'x' });
      window.DIALOG_FOCUS = box[0];
      box.dialog('close');
      expect(window.DIALOG_FOCUS).to.be.null;
    });

    it('closes through window.alert, with its callback', () => {
      const closeCallback = sinon.spy();
      const box = window.alert('a\tb', false, closeCallback);
      expect(box.attr('id')).to.equal('dialog-anon-0');
      expect(box.html()).to.equal(asParsed(window.convertTextToTableMagic('a\tb')));
      box.dialog('close');
      expect(closeCallback.calledOnce).to.be.true;
      expect(window.alert('<i>x</i>', true).html()).to.equal('<i>x</i>');
    });

    it("takes what the browser's alert takes: any value, shown as its string", () => {
      const shown = (value) => {
        try {
          return window.alert(value).text();
        } catch {
          return 'throws';
        }
      };
      expect([shown(1), shown(['hello']), shown(null)]).to.deep.equal(expected('alertAnyValue'));
    });
  });

  describe('collapse and expand', () => {
    const collapseButton = (box) => box.dialog('widget').find('.ui-dialog-titlebar-button-collapse');

    it('hides the content and the buttons, swaps the classes and calls the callbacks on the element', () => {
      const collapseCallback = sinon.spy();
      const expandCallback = sinon.spy();
      const box = window.dialog({ html: 'x', collapseCallback, expandCallback });
      const button = collapseButton(box);

      button.trigger('click');
      expect(box.data('collapsed')).to.be.true;
      expect(collapseCallback.calledOnce).to.be.true;
      expect(collapseCallback.calledOn(box[0])).to.be.true;
      expect(expandCallback.called).to.be.false;
      expect(button.hasClass('ui-dialog-titlebar-button-collapse-collapsed')).to.be.true;
      expect(button.hasClass('ui-dialog-titlebar-button-collapse-expanded')).to.be.false;
      expect(box.css('display')).to.equal('none');
      expect(box.dialog('widget').find('.ui-dialog-buttonpane').css('display')).to.equal('none');

      button.trigger('click');
      expect(box.data('collapsed')).to.be.false;
      expect(expandCallback.calledOnce).to.be.true;
      expect(expandCallback.calledOn(box[0])).to.be.true;
      expect(button.hasClass('ui-dialog-titlebar-button-collapse-expanded')).to.be.true;
      expect(box.css('display')).to.not.equal('none');
    });

    it('calls collapseExpandCallback in place of the others, with whether it collapses', () => {
      const collapseCallback = sinon.spy();
      const collapseExpandCallback = sinon.spy();
      const box = window.dialog({ html: 'x', collapseCallback, collapseExpandCallback });
      collapseButton(box).trigger('click');
      collapseButton(box).trigger('click');
      expect(collapseCallback.called).to.be.false;
      expect(collapseExpandCallback.args).to.deep.equal([[true], [false]]);
      expect(collapseExpandCallback.calledOn(box[0])).to.be.true;
    });

    it('reads the callbacks from the data of the element, where plugins may replace them', () => {
      const box = window.dialog({ html: 'x' });
      const replaced = sinon.spy();
      box.data('collapseCallback', replaced);
      collapseButton(box).trigger('click');
      expect(replaced.calledOnce).to.be.true;
    });
  });

  describe('focus', () => {
    // a dialog takes the focus as it opens (jsdom lays nothing out, so moveToTop never finds it below another)
    it('calls focusCallback, blurs the dialog that had the focus and marks the titles', () => {
      const blurCallback = sinon.spy();
      const first = window.dialog({ id: 'one', html: 'x', blurCallback });
      expect(window.DIALOG_FOCUS === first[0]).to.be.true;

      const focusCallback = sinon.spy();
      const second = window.dialog({ id: 'two', html: 'y', focusCallback });
      expect(focusCallback.calledOn(second[0])).to.be.true;
      expect(blurCallback.calledOnce).to.be.true;
      expect(blurCallback.calledOn(first[0])).to.be.true;
      expect(window.DIALOG_FOCUS === second[0]).to.be.true;

      const title = (box) => box.dialog('widget').find('.ui-dialog-title');
      expect(title(first).hasClass('ui-dialog-title-inactive')).to.be.true;
      expect(title(first).hasClass('ui-dialog-title-active')).to.be.false;
      expect(title(second).hasClass('ui-dialog-title-active')).to.be.true;
    });
  });
});
