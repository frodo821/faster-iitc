import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of IITC.toolbox: the buttons plugins add, update and remove, the links it draws in #toolbox_component,
 * their order, and the links plugins still put in the legacy #toolbox, which it takes over.
 * Baseline: upstream (see ./deviations.js).
 */

// the mutation observer of the legacy toolbox runs as a microtask
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('boundary: IITC.toolbox', () => {
  let outside;
  let toolbox;
  let legacy;
  let component;
  let ownObserver;

  before(async () => {
    outside = IITC.toolbox;
    ownObserver = !globalThis.MutationObserver;
    if (ownObserver) globalThis.MutationObserver = document.defaultView.MutationObserver;
    // what boot puts in the sidebar before the module runs
    document.body.insertAdjacentHTML('beforeend', '<div id="toolbox"></div><div id="toolbox_component"></div>');
    legacy = document.getElementById('toolbox');
    component = document.getElementById('toolbox_component');
    await import('../../core/code/toolbox.js');
    toolbox = IITC.toolbox;
  });

  after(() => {
    if (ownObserver) delete globalThis.MutationObserver;
    legacy.remove();
    component.remove();
    if (outside === undefined) delete IITC.toolbox;
    else IITC.toolbox = outside;
  });

  beforeEach(() => {
    IITC.toolbox = toolbox;
  });

  afterEach(() => {
    sinon.restore();
    toolbox.sortMethod = (...args) => IITC.toolbox._defaultSortMethod(...args);
    for (const id of Object.keys(toolbox.buttons)) {
      delete toolbox.buttons[id];
      document.getElementById(id)?.remove();
    }
    legacy.replaceChildren();
    component.replaceChildren();
  });

  const add = (args) => toolbox.addButton(args);
  const labels = () => Array.from(component.children, (a) => a.textContent);

  it('has the same members, of the same kind and arity', () => {
    expect(Object.keys(toolbox)).to.deep.equal([
      'buttons',
      '_defaultSortMethod',
      'sortMethod',
      'addButton',
      'updateButton',
      'removeButton',
      '_renderButton',
      '_applySort',
      'setSortMethod',
      '_syncWithLegacyToolbox',
    ]);
    const arity = { _defaultSortMethod: 2, sortMethod: 0, addButton: 1, updateButton: 2, removeButton: 1, _renderButton: 1, _applySort: 0, setSortMethod: 1 };
    for (const [name, length] of Object.entries(arity)) {
      expect(toolbox[name].length, name).to.equal(length);
      // arrows and methods alike have no prototype
      expect(toolbox[name], name).to.not.have.property('prototype');
    }
    expect(toolbox._syncWithLegacyToolbox.length).to.equal(0);
  });

  describe('addButton', () => {
    it('needs a label and an action', () => {
      const warn = sinon.stub(console, 'warn');
      expect(toolbox.addButton({ action: () => {} })).to.be.null;
      expect(toolbox.addButton({ label: 'x' })).to.be.null;
      expect(warn.args).to.deep.equal([['Required parameter "label" are missing.'], ['Required parameter "action" are missing.']]);
      expect(component.children.length).to.equal(0);
    });

    it('keeps the arguments under the id, and draws a link with the label and the action', () => {
      const action = sinon.spy();
      const args = { id: 'my-button', label: 'Mine', action };
      expect(add(args)).to.equal('my-button');
      expect(toolbox.buttons['my-button'] === args).to.be.true;
      const link = document.getElementById('my-button');
      expect(link.tagName).to.equal('A');
      expect(link.parentElement === component).to.be.true;
      expect(link.textContent).to.equal('Mine');
      expect(link.onclick === action).to.be.true;
      link.click();
      expect(action.calledOnce).to.be.true;
    });

    it('makes an id when none is given', () => {
      const id = add({ label: 'Anon', action: () => {} });
      expect(id).to.match(/^toolbox-btn-\d+-[a-z0-9]{1,9}$/);
      expect(document.getElementById(id).textContent).to.equal('Anon');
    });

    it('sets the popover, class, access key and mouseover of the link', () => {
      const mouseover = () => {};
      add({ id: 'full', label: 'Full', action: () => {}, title: 'Tip', class: 'a b', accessKey: 'k', mouseover });
      const link = document.getElementById('full');
      expect(link.dataset.popover).to.equal('Tip');
      expect(link.hasAttribute('title')).to.be.false;
      expect(link.className).to.equal('a b');
      expect(link.accessKey).to.equal('k');
      expect(link.onmouseover === mouseover).to.be.true;

      add({ id: 'old-key', label: 'Old', action: () => {}, access_key: 'o' });
      expect(document.getElementById('old-key').accessKey).to.equal('o');
      add({ id: 'lower-key', label: 'Lower', action: () => {}, accesskey: 'l' });
      expect(document.getElementById('lower-key').accessKey).to.equal('l');
    });

    it('puts a Font Awesome icon or a Material Symbols ligature before the label', () => {
      add({ id: 'fa', label: 'Book', action: () => {}, icon: 'fa-book' });
      expect(document.getElementById('fa').innerHTML).to.equal('<i class="fa fa-book"></i>Book');
      add({ id: 'ms', label: 'Pin', action: () => {}, icon: 'push_pin' });
      expect(document.getElementById('ms').innerHTML).to.equal('<iitc-icon>push_pin</iitc-icon>Pin');
      add({ id: 'escaped', label: '<b>', action: () => {} });
      expect(document.getElementById('escaped').innerHTML).to.equal('&lt;b&gt;');
    });

    it('orders the links by label', () => {
      add({ label: 'b', action: () => {} });
      add({ label: 'C', action: () => {} });
      add({ label: 'a', action: () => {} });
      expect(labels()).to.deep.equal(['a', 'b', 'C']);
    });
  });

  describe('updateButton', () => {
    it('merges into the same arguments and draws the same link again', () => {
      const args = { id: 'up', label: 'Before', action: () => {}, title: 'T' };
      add(args);
      add({ id: 'other', label: 'M', action: () => {} });
      const link = document.getElementById('up');
      const action = () => {};
      expect(toolbox.updateButton('up', { label: 'Z after', action, icon: 'fa-x' })).to.be.true;
      expect(toolbox.buttons.up === args).to.be.true;
      expect(args).to.include({ label: 'Z after', action, title: 'T', icon: 'fa-x' });
      expect(document.getElementById('up') === link).to.be.true;
      expect(link.innerHTML).to.equal('<i class="fa fa-x"></i>Z after');
      expect(link.onclick === action).to.be.true;
      expect(labels()).to.deep.equal(['M', 'Z after']);
    });

    it('warns and returns false for an unknown id', () => {
      const warn = sinon.stub(console, 'warn');
      expect(toolbox.updateButton('nope', { label: 'x' })).to.be.false;
      expect(warn.calledWith('Button with ID nope not found.')).to.be.true;
    });
  });

  describe('removeButton', () => {
    it('forgets the button and removes its link', () => {
      add({ id: 'gone', label: 'Gone', action: () => {} });
      expect(toolbox.removeButton('gone')).to.be.true;
      expect(toolbox.buttons).to.not.have.property('gone');
      expect(document.getElementById('gone')).to.be.null;
    });

    it('warns and returns false for an unknown id', () => {
      const warn = sinon.stub(console, 'warn');
      expect(toolbox.removeButton('nope')).to.be.false;
      expect(warn.calledWith('Button with ID nope not found for removal.')).to.be.true;
    });
  });

  describe('sorting', () => {
    it('sorts with the method set, given the arguments of the buttons', () => {
      add({ id: 's1', label: 'a', action: () => {}, rank: 2 });
      add({ id: 's2', label: 'b', action: () => {}, rank: 1 });
      const method = sinon.spy((a, b) => a.rank - b.rank);
      toolbox.setSortMethod(method);
      expect(toolbox.sortMethod === method).to.be.true;
      expect(labels()).to.deep.equal(['b', 'a']);
      expect(method.args.flat().every((args) => args === toolbox.buttons.s1 || args === toolbox.buttons.s2)).to.be.true;
    });

    it('falls back to the default method when the method set throws', () => {
      const error = sinon.stub(console, 'error');
      add({ label: 'b', action: () => {} });
      add({ label: 'a', action: () => {} });
      toolbox.setSortMethod(() => {
        throw new Error('bad');
      });
      expect(labels()).to.deep.equal(['a', 'b']);
      expect(error.calledWith('Sorting function produced error')).to.be.true;
    });

    it('sorts by default through _defaultSortMethod, which plugins may replace', () => {
      const saved = toolbox._defaultSortMethod;
      try {
        toolbox._defaultSortMethod = (a, b) => b.label.localeCompare(a.label);
        add({ label: 'a', action: () => {} });
        add({ label: 'b', action: () => {} });
        expect(labels()).to.deep.equal(['b', 'a']);
      } finally {
        toolbox._defaultSortMethod = saved;
      }
    });
  });

  describe('the legacy toolbox', () => {
    it('takes over the links plugins add to #toolbox', async () => {
      const old = document.createElement('a');
      old.id = 'plugin-link';
      old.className = 'plugin-class';
      old.title = 'Plugin tip';
      old.accessKey = 'p';
      old.innerHTML = '<i class="fa fa-star other"></i> Plugin ';
      const click = sinon.spy();
      old.addEventListener('click', click);
      legacy.append(old);
      await settle();

      const id = 'legacy-toolbox-btn-plugin-link';
      const args = toolbox.buttons[id];
      expect(args).to.include({ id, label: 'Plugin', class: 'plugin-class', title: 'Plugin tip', accessKey: 'p', icon: 'fa-star', mouseover: undefined });
      const link = document.getElementById(id);
      expect(link.parentElement === component).to.be.true;
      expect(link.innerHTML).to.equal('<i class="fa fa-star"></i>Plugin');
      expect(link.dataset.popover).to.equal('Plugin tip');
      link.click();
      expect(click.calledOnce).to.be.true;
    });

    it('names a link without id after its label, and follows changes of it', async () => {
      const old = document.createElement('a');
      old.textContent = 'No id';
      legacy.append(old);
      await settle();
      expect(toolbox.buttons).to.have.property('legacy-toolbox-btn-No id');

      old.id = 'later';
      await settle();
      expect(toolbox.buttons['legacy-toolbox-btn-later']).to.include({ label: 'No id' });
    });

    it('leaves alone what is not a link', async () => {
      legacy.insertAdjacentHTML('beforeend', '<span>text</span>');
      await settle();
      expect(Object.keys(toolbox.buttons)).to.deep.equal([]);
    });
  });
});
