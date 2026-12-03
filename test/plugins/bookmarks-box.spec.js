import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { freshPlugin } from './_source.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../core/code/options.js');

const view = document.defaultView;

// runs the onclick attribute of an element as the browser does, with `this` the element
const click = (element) => new Function('event', element.getAttribute('onclick')).call(element, new view.MouseEvent('click'));
// HTML without the onclick attributes, which are run in the tests instead
const shape = (html) => html.replace(/ onclick="[^"]*"/g, '');

const stored = () => ({
  maps: {
    idOthers: { label: 'Others', state: 1, bkmrk: { m1: { label: '', latlng: '1.5,2.5', z: 12 } } },
    f1: { label: 'Trips &amp; more', state: 0, bkmrk: { m2: { label: 'Paris', latlng: '48.8,2.3', z: 15 } } },
  },
  portals: {
    idOthers: { label: 'Others', state: 1, bkmrk: { p1: { guid: 'g1', latlng: '3,4', label: 'Fountain' } } },
    f2: { label: 'Farm', state: 1, bkmrk: { p2: { guid: 'g2', latlng: '5,6', label: 'Statue' }, p3: { guid: 'g3', latlng: '7,8', label: 'Tower' } } },
  },
});

describe('bookmarks box', () => {
  let bookmarks;
  let original;
  let replaced;
  let jqueryUI;
  let sortables;
  let hooks;

  const hook = (name) => hooks.filter(([event]) => event === name).map(([, callback]) => callback);

  const boot = async ({ smart = false, appPanes = false, box } = {}) => {
    localStorage.setItem('plugin-bookmarks', JSON.stringify(stored()));
    if (box) localStorage.setItem('plugin-bookmarks-box', JSON.stringify(box));
    IITC.utils = { isSmartphone: () => smart, isTouchDevice: () => false, escapeHtml: (text) => text };
    window.useAppPanes = () => appPanes;
    const setup = await freshPlugin('bookmarks');
    bookmarks = window.plugin.bookmarks;
    setup();
  };

  before(() => {
    original = window.plugin.bookmarks;
    replaced = {
      L: globalThis.L,
      utils: IITC.utils,
      portal: IITC.portal,
      toolbox: IITC.toolbox,
      iitcMap: IITC.map,
      registerMarkerForOMS: window.registerMarkerForOMS,
      map: window.map,
      addHook: window.addHook,
      runHooks: window.runHooks,
      useAppPanes: window.useAppPanes,
      app: window.app,
      layerChooser: window.layerChooser,
      dialog: window.dialog,
      show: window.show,
      selectedPortal: window.selectedPortal,
      portalslist: window.plugin.portalslist,
      drawTools: window.plugin.drawTools,
      formatDistance: window.formatDistance,
      Storage: globalThis.Storage,
      getComputedStyle: globalThis.getComputedStyle,
      Sortable: globalThis.Sortable,
      refresh: IITC.options.refresh,
      register: IITC.options.register,
    };
    jqueryUI = { draggable: $.fn.draggable, disableSelection: $.fn.disableSelection, colorHook: $.cssHooks.color };
    // jQuery UI, which other specs load into this process, animates colors with a hook that fails here
    delete $.cssHooks.color;
  });

  after(() => {
    globalThis.L = replaced.L;
    Object.assign(IITC, { utils: replaced.utils, portal: replaced.portal, toolbox: replaced.toolbox, map: replaced.iitcMap });
    Object.assign(IITC.options, { refresh: replaced.refresh, register: replaced.register });
    Object.assign(window, {
      map: replaced.map,
      addHook: replaced.addHook,
      runHooks: replaced.runHooks,
      useAppPanes: replaced.useAppPanes,
      app: replaced.app,
      layerChooser: replaced.layerChooser,
      dialog: replaced.dialog,
      show: replaced.show,
      selectedPortal: replaced.selectedPortal,
      formatDistance: replaced.formatDistance,
      registerMarkerForOMS: replaced.registerMarkerForOMS,
    });
    Object.assign(window.plugin, { bookmarks: original, portalslist: replaced.portalslist, drawTools: replaced.drawTools });
    Object.assign(globalThis, { Storage: replaced.Storage, getComputedStyle: replaced.getComputedStyle, Sortable: replaced.Sortable });
    Object.assign($.fn, { draggable: jqueryUI.draggable, disableSelection: jqueryUI.disableSelection });
    if (jqueryUI.colorHook) $.cssHooks.color = jqueryUI.colorHook;
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    hooks = [];
    window.addHook = (event, callback) => hooks.push([event, callback]);
    window.runHooks = sinon.spy();
    window.app = { addPane: sinon.spy() };
    window.layerChooser = { addOverlay: sinon.spy() };
    window.dialog = sinon.spy();
    window.show = sinon.spy();
    window.selectedPortal = null;
    window.formatDistance = (distance) => `${Math.round(distance)}m`;
    window.map = { setView: sinon.spy(), getCenter: () => ({ lat: 1.23456789, lng: 9.87654321 }), getZoom: () => '14' };
    delete window.plugin.portalslist;
    delete window.plugin.drawTools;
    globalThis.Storage = view.Storage;
    globalThis.getComputedStyle = view.getComputedStyle.bind(view);
    IITC.options.refresh = sinon.spy();
    IITC.options.register = sinon.spy();
    IITC.toolbox = { addButton: sinon.spy() };
    IITC.portal = { highlighter: { add: sinon.spy() }, zoomToAndShow: sinon.spy() };
    // the stars on the map
    IITC.map = { tooltipAnchors: { pinHead: [0, -30] } };
    window.registerMarkerForOMS = () => {};
    globalThis.L = {
      ...replaced.L,
      LayerGroup: class {
        removeLayer() {}
      },
      Icon: class {},
      Marker: class {
        on() {}
        addTo() {}
        bindTooltip() {}
      },
      DomUtil: {
        create: (tag, className, parent) => {
          const element = document.createElement(tag);
          if (className) element.className = className;
          parent?.append(element);
          return element;
        },
      },
      DomEvent: {
        on: (element, type, handler) => element.addEventListener(type, handler),
        preventDefault: (event) => event.preventDefault(),
        disableClickPropagation() {},
      },
      Control: {
        extend: (proto) =>
          class {
            addTo() {
              document.body.append(proto.onAdd());
              return this;
            }
          },
      },
    };
    // SortableJS: the lists made sortable, and whether they were let go of
    sortables = [];
    globalThis.Sortable = class {
      constructor(el, options) {
        Object.assign(this, { el, options, destroyed: false });
        sortables.push(this);
      }

      destroy() {
        this.destroyed = true;
      }
    };
    // jQuery UI
    $.fn.draggable = sinon.spy(function () {
      return this;
    });
    $.fn.disableSelection = sinon.spy(function () {
      return this;
    });
    sinon.stub(console, 'log');
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('on the desktop', () => {
    beforeEach(() => boot({ box: { show: 1, page: 0, pos: { x: 120, y: 80 } } }));

    it('puts the box in the page where it was left, draggable', () => {
      const box = document.getElementById('bookmarksBox');
      expect(box.parentElement).to.equal(document.body);
      expect(box.style.top).to.equal('120px');
      expect(box.style.left).to.equal('80px');
      expect(box.style.display).to.equal('');

      const draggable = $.fn.draggable.firstCall;
      expect(draggable.thisValue[0]).to.equal(box);
      expect(draggable.args).to.deep.equal([{ handle: '.handle', containment: 'window' }]);
      expect($.fn.disableSelection.firstCall.thisValue.toArray().length).to.be.above(5);
      expect(document.querySelector('#bookmarksBox #bookmarksMove')).to.be.null;
      expect(IITC.toolbox.addButton.firstCall.args[0]).to.include({ label: 'Auto draw', accesskey: 'q', action: bookmarks.dialogDrawer });
      expect(document.head.querySelector('style')).to.exist;
    });

    it('lists the bookmarks of both kinds, the folder of the others last', () => {
      expect(shape(document.getElementById('bkmrk_maps').innerHTML)).to.equal(
        '  <div class="addForm">   <input placeholder="Insert label">   <a class="newMap">+ Map</a>   <a class="newFolder">+ Folder</a>  </div> ' +
          '<ul>' +
          '<li class="bookmarkFolder" id="f1"><span class="folderLabel"><a class="bookmarksRemoveFrom" data-popover="Remove this folder" aria-label="Remove this folder">' +
          '<iitc-icon fallback="X">close</iitc-icon></a><a class="bookmarksAnchor"><span></span>Trips &amp; more</a></span>' +
          '<ul><li class="bkmrk" id="m2"><a class="bookmarksRemoveFrom" data-popover="Remove from bookmarks" aria-label="Remove from bookmarks"><iitc-icon fallback="X">close</iitc-icon></a>' +
          '<a class="bookmarksLink">Paris</a></li></ul></li>' +
          '<li class="bookmarkFolder othersBookmarks open" id="idOthers"><ul><li class="bkmrk" id="m1"><a class="bookmarksRemoveFrom" data-popover="Remove from bookmarks" aria-label="Remove from bookmarks">' +
          '<iitc-icon fallback="X">close</iitc-icon></a><a class="bookmarksLink">1.5,2.5 [12]</a></li></ul></li>' +
          '</ul>'
      );
      expect([...document.querySelectorAll('#bkmrk_portals li')].map((li) => `${li.id}:${li.className}`)).to.deep.equal([
        'f2:bookmarkFolder open',
        'p2:bkmrk',
        'p3:bkmrk',
        'idOthers:bookmarkFolder othersBookmarks open',
        'p1:bkmrk',
      ]);
    });

    it('makes the folders, and the bookmarks within and between the folders of a list, sortable', () => {
      const folders = sortables.filter((sortable) => sortable.options.draggable === 'li.bookmarkFolder:not(.othersBookmarks)');
      const items = sortables.filter((sortable) => sortable.options.draggable === 'li.bkmrk');
      expect(folders.map((sortable) => sortable.el)).to.deep.equal([...document.querySelectorAll('.bookmarkList > ul')]);
      expect(items.map((sortable) => sortable.el)).to.deep.equal([...document.querySelectorAll('.bookmarkList > ul > li > ul')]);
      expect(sortables).to.have.lengthOf(folders.length + items.length);
      for (const sortable of folders) {
        expect(sortable.options).to.include({ handle: '.bookmarksAnchor', ghostClass: 'sortable-placeholder', delay: 200, delayOnTouchOnly: true });
      }
      // a bookmark moves only between the folders of its list
      for (const sortable of items) {
        expect(sortable.options).to.include({ handle: '.bookmarksLink', group: sortable.el.closest('.bookmarkList').id, ghostClass: 'sortable-placeholder' });
      }

      const sortFolder = sinon.stub(bookmarks, 'sortFolder');
      const sortBookmark = sinon.stub(bookmarks, 'sortBookmark');
      const inPortals = (sortable) => sortable.el.closest('#bkmrk_portals');
      folders.find(inPortals).options.onUpdate();
      expect(sortFolder.calledOnceWith('bkmrk_portals')).to.be.true;
      const portalItems = items.find(inPortals);
      // dropped where it was taken from
      portalItems.options.onEnd({ from: portalItems.el, to: portalItems.el, oldIndex: 1, newIndex: 1 });
      expect(sortBookmark.called).to.be.false;
      portalItems.options.onEnd({ from: portalItems.el, to: portalItems.el, oldIndex: 1, newIndex: 0 });
      portalItems.options.onEnd({ from: portalItems.el, to: items.filter(inPortals).at(-1).el, oldIndex: 1, newIndex: 1 });
      expect(sortBookmark.args).to.deep.equal([['bkmrk_portals'], ['bkmrk_portals']]);
    });

    it('opens a map bookmark', () => {
      click(document.querySelector('#m2 .bookmarksLink'));
      expect(window.map.setView.calledOnceWith([48.8, 2.3], 15)).to.be.true;
      expect(window.show.called).to.be.false;
    });

    it('opens a portal bookmark, and selects it', () => {
      const other = document.querySelector('#p1 .bookmarksLink');
      other.classList.add('selected');
      click(document.querySelector('#p2 .bookmarksLink'));
      expect(IITC.portal.zoomToAndShow.calledOnceWith('g2', [5, 6])).to.be.true;
      expect(other.className).to.equal('bookmarksLink');
    });

    it('switches between maps and portals', () => {
      const unrelated = document.body.appendChild(document.createElement('h5'));
      unrelated.className = 'current';
      click(document.querySelector('#bookmarksTypeBar h5.bkmrk_portals'));

      expect(bookmarks.statusBox.page).to.equal(1);
      expect(JSON.parse(localStorage.getItem('plugin-bookmarks-box')).page).to.equal(1);
      expect([...document.querySelectorAll('h5')].map((h5) => h5.className)).to.deep.equal(['bkmrk_maps', 'bkmrk_portals current', '']);
      expect(document.getElementById('bkmrk_maps').className).to.equal('bookmarkList');
      expect(document.getElementById('bkmrk_portals').className).to.equal('bookmarkList current');

      click(document.querySelector('#bookmarksTypeBar h5.bkmrk_maps'));
      expect(document.getElementById('bkmrk_maps').className).to.equal('bookmarkList current');
      expect(document.getElementById('bkmrk_portals').className).to.equal('bookmarkList');
    });

    it('opens and closes a folder', () => {
      click(document.querySelector('#f1 .bookmarksAnchor'));
      expect(document.getElementById('f1').className).to.equal('bookmarkFolder open');
      expect(bookmarks.currentProject.maps.f1.state).to.equal(1);
      expect(JSON.parse(localStorage.getItem('plugin-bookmarks')).maps.f1.state).to.equal(1);
      expect(window.runHooks.calledOnceWith('pluginBkmrksEdit', { target: 'folder', action: 'open', id: 'f1' })).to.be.true;

      click(document.querySelector('#f1 .bookmarksAnchor'));
      expect(document.getElementById('f1').className).to.equal('bookmarkFolder');
      expect(bookmarks.currentProject.maps.f1.state).to.equal(0);
      expect(window.runHooks.lastCall.args).to.deep.equal(['pluginBkmrksEdit', { target: 'folder', action: 'close', id: 'f1' }]);
    });

    it('adds a map with the label typed, and a folder', () => {
      sinon.stub(bookmarks, 'generateID').returns('idNew');
      const input = document.querySelector('#bkmrk_maps .addForm input');
      input.value = 'Home <b>';
      click(document.querySelector('#bkmrk_maps .newMap'));

      expect(input.value).to.equal('');
      expect(bookmarks.currentProject.maps.idOthers.bkmrk.idNew).to.deep.equal({ label: 'Home &lt;b&gt;', latlng: '1.234568,9.876543', z: 14 });
      expect(document.querySelector('#bkmrk_maps #idNew .bookmarksLink').textContent).to.equal('Home <b>');
      expect(window.runHooks.calledOnceWith('pluginBkmrksEdit', { target: 'map', action: 'add', id: 'idNew' })).to.be.true;

      bookmarks.generateID.returns('idFolder');
      click(document.querySelector('#bkmrk_portals .newFolder'));
      expect(bookmarks.currentProject.portals.idFolder).to.deep.equal({ label: 'Folder', state: 1, bkmrk: {} });
      expect(window.runHooks.lastCall.args).to.deep.equal(['pluginBkmrksEdit', { target: 'folder', action: 'add', id: 'idFolder' }]);
      expect(Object.keys(JSON.parse(localStorage.getItem('plugin-bookmarks')).portals)).to.deep.equal(['idOthers', 'f2', 'idFolder']);
    });

    it('removes a map, a portal and a folder', () => {
      click(document.querySelector('#m2 .bookmarksRemoveFrom'));
      expect(document.getElementById('m2')).to.be.null;
      expect(bookmarks.currentProject.maps.f1.bkmrk).to.deep.equal({});
      expect(window.runHooks.lastCall.args).to.deep.equal(['pluginBkmrksEdit', { target: 'map', action: 'remove', id: 'm2' }]);

      click(document.querySelector('#p2 .bookmarksRemoveFrom'));
      expect(document.getElementById('p2')).to.be.null;
      expect(Object.keys(bookmarks.currentProject.portals.f2.bkmrk)).to.deep.equal(['p3']);
      expect(window.runHooks.lastCall.args).to.deep.equal(['pluginBkmrksEdit', { target: 'portal', action: 'remove', folder: 'f2', id: 'p2', guid: 'g2' }]);

      click(document.querySelector('#f2 .folderLabel .bookmarksRemoveFrom'));
      expect(document.getElementById('f2')).to.be.null;
      expect(Object.keys(bookmarks.currentProject.portals)).to.deep.equal(['idOthers']);
      expect(window.runHooks.lastCall.args).to.deep.equal(['pluginBkmrksEdit', { target: 'folder', action: 'remove', id: 'f2' }]);
      expect(JSON.parse(localStorage.getItem('plugin-bookmarks'))).to.deep.equal(bookmarks.currentProject);
    });

    it('switches the delete and move modes', () => {
      const box = document.getElementById('bookmarksBox');
      click(document.getElementById('bookmarksDel'));
      expect(box.className).to.equal('deleteMode');
      bookmarks.moveMode();
      expect(box.className).to.equal('moveMode');
      bookmarks.deleteMode();
      expect(box.className).to.equal('deleteMode');
      bookmarks.deleteMode();
      expect(box.className).to.equal('');
    });

    it('minimizes the box', () => {
      click(document.getElementById('bookmarksMin'));
      expect(document.getElementById('bookmarksBox').style.height).to.equal('0px');
      expect(bookmarks.statusBox.show).to.equal(0);
      bookmarks.switchStatusBkmrksBox('switch');
      expect(document.getElementById('bookmarksBox').style.height).to.equal('auto');
    });

    it('keeps the order of folders and bookmarks dragged', () => {
      const portals = document.querySelector('#bkmrk_portals > ul');
      portals.prepend(document.getElementById('idOthers'));
      bookmarks.sortFolder('bkmrk_portals');
      expect(Object.keys(bookmarks.currentProject.portals)).to.deep.equal(['idOthers', 'f2']);
      expect(window.runHooks.calledOnceWith('pluginBkmrksEdit', { target: 'folder', action: 'sort' })).to.be.true;

      // p3 first, and p1 into the folder
      const farm = document.querySelector('#f2 > ul');
      farm.prepend(document.getElementById('p3'));
      farm.append(document.getElementById('p1'));
      bookmarks.sortBookmark('bkmrk_portals');
      expect(Object.keys(bookmarks.currentProject.portals)).to.deep.equal(['idOthers', 'f2']);
      expect(Object.keys(bookmarks.currentProject.portals.f2.bkmrk)).to.deep.equal(['p3', 'p2', 'p1']);
      expect(bookmarks.currentProject.portals.idOthers.bkmrk).to.deep.equal({});
      expect(JSON.parse(localStorage.getItem('plugin-bookmarks'))).to.deep.equal(bookmarks.currentProject);
      expect(window.runHooks.lastCall.args).to.deep.equal(['pluginBkmrksEdit', { target: 'bookmarks', action: 'sort' }]);
    });

    it('lists the bookmarks again from the storage', () => {
      const data = stored();
      delete data.maps.f1;
      localStorage.setItem('plugin-bookmarks', JSON.stringify(data));
      bookmarks.refreshBkmrks();
      expect(document.querySelectorAll('#bkmrk_maps > ul')).to.have.lengthOf(1);
      expect(document.getElementById('f1')).to.be.null;
      expect(document.querySelector('#bkmrk_maps > .addForm')).to.exist;
      // the lists drawn before are let go of, and the new ones are sortable
      const before = sortables.filter((sortable) => sortable.destroyed);
      expect(before).to.have.length.above(0);
      expect(before.every((sortable) => !sortable.el.isConnected)).to.be.true;
      expect(sortables.filter((sortable) => !sortable.destroyed).map((sortable) => sortable.el)).to.deep.equal([
        ...document.querySelectorAll('.bookmarkList > ul, .bookmarkList > ul > li > ul'),
      ]);
      expect(IITC.options.refresh.calledWith('bookmarks')).to.be.true;
    });

    it('keeps or resets the position of the box', () => {
      const box = document.getElementById('bookmarksBox');
      box.style.top = '33px';
      box.style.left = '44px';
      expect(bookmarks.optBox('save')).to.equal('Position saved');
      expect(bookmarks.statusBox.pos).to.deep.equal({ x: 33, y: 44 });

      expect(bookmarks.optBox('reset')).to.equal('Position reset');
      expect([box.style.top, box.style.left]).to.deep.equal(['100px', '100px']);
      expect(JSON.parse(localStorage.getItem('plugin-bookmarks-box')).pos).to.deep.equal({ x: 100, y: 100 });
      expect(bookmarks.optBox('other')).to.be.undefined;
    });

    describe('star of the selected portal', () => {
      beforeEach(() => {
        document.body.insertAdjacentHTML(
          'beforeend',
          '<div id="updatestatus"></div><div id="portaldetails"><h3 class="title">Statue</h3><div class="imgpreview"></div></div>'
        );
      });

      it('shows a star in the details, filled for a bookmarked portal', () => {
        const clock = sinon.useFakeTimers();
        window.selectedPortal = 'g2';
        bookmarks.onPortalSelected();
        bookmarks.onPortalSelected();
        clock.tick(0);

        const stars = document.querySelectorAll('.bkmrksStar');
        expect(stars).to.have.lengthOf(1);
        expect(stars[0].parentElement.className).to.equal('title');
        expect(stars[0].parentElement.firstChild).to.equal(stars[0]);
        expect(stars[0].className).to.equal('bkmrksStar favorite');
        expect(document.querySelector('#p2 .bookmarksLink').className).to.equal('bookmarksLink selected');

        window.selectedPortal = 'g9';
        bookmarks.onPortalSelected();
        expect(document.querySelectorAll('.bkmrksStar')).to.have.lengthOf(0);
        clock.tick(0);
        expect(document.querySelector('.bkmrksStar').className).to.equal('bkmrksStar');
        expect(document.querySelectorAll('.bookmarksLink.selected')).to.have.lengthOf(0);

        window.selectedPortal = null;
        bookmarks.onPortalSelected();
        clock.tick(0);
        expect(document.querySelectorAll('.bkmrksStar')).to.have.lengthOf(0);
      });

      it('says so when the browser has no localStorage', () => {
        const clock = sinon.useFakeTimers();
        globalThis.Storage = undefined;
        window.selectedPortal = 'g2';
        bookmarks.onPortalSelected();
        clock.tick(0);
        expect(document.querySelector('#portaldetails .imgpreview').nextElementSibling.outerHTML).to.equal(bookmarks.htmlDisabledMessage);
      });
    });

    it('moves a bookmark to a folder picked in a dialog', () => {
      bookmarks.dialogMobileSort('portals', document.querySelector('#p2 .bookmarksLink'));
      expect(bookmarks.mobileSortIDb).to.equal('p2');
      expect(bookmarks.mobileSortIDf).to.equal('f2');
      const options = window.dialog.firstCall.args[0];
      expect(options).to.include({ dialogClass: 'ui-dialog-bkmrksSet-copy', id: 'plugin-bookmarks-move-bookmark', title: 'Bookmarks - Move Bookmark' });
      expect(shape(options.html)).to.equal(
        '<div class="bookmarksDialog" id="bookmarksDialogMobileSort"><h3>portals:</h3>' +
          '<div class="bookmarkFolder" id="f2" data-type="portals" data-id="f2">Farm</div>' +
          '<div class="bookmarkFolder" id="idOthers" data-type="portals" data-id="idOthers">Others</div></div>'
      );

      const dialog = document.body.appendChild(document.createElement('div'));
      dialog.innerHTML = options.html;
      // the ids are those of the box too, which jsdom finds first for #id
      click(dialog.querySelector('[id="idOthers"]'));
      expect(Object.keys(bookmarks.currentProject.portals.idOthers.bkmrk)).to.deep.equal(['p1', 'p2']);
      expect(bookmarks.mobileSortIDf).to.equal('idOthers');
      expect(window.runHooks.calledWith('pluginBkmrksEdit', { target: 'bookmarks', action: 'sort' })).to.be.true;
    });

    it('lists the folders of both kinds for a dialog', () => {
      expect(shape(bookmarks.dialogLoadListFolders('box', 'act', false, 0))).to.equal(
        '<div class="bookmarksDialog" id="box"><h3>maps:</h3><div class="bookmarkFolder" id="f1" data-type="maps" data-id="f1">Trips &amp; more</div>' +
          '<h3>portals:</h3><div class="bookmarkFolder" id="f2" data-type="portals" data-id="f2">Farm</div></div>'
      );
      expect(bookmarks.dialogLoadListFolders('box', 'act', false, 1)).to.contain('onclick="act(this);return false;"');
    });
  });

  describe('auto draw', () => {
    let drawn;

    beforeEach(async () => {
      await boot();
      drawn = [];
      window.plugin.drawTools = { lineOptions: { line: 1 }, polygonOptions: { polygon: 1 }, drawnItems: {} };
      globalThis.L.geodesicPolyline = (latlngs, options) => ({ type: 'line', latlngs, options, getBounds: () => 'line bounds' });
      globalThis.L.geodesicPolygon = (latlngs, options) => ({ type: 'polygon', latlngs, options, getBounds: () => 'polygon bounds' });
      globalThis.L.LatLng = class {
        constructor(lat, lng) {
          this.lat = lat;
          this.lng = lng;
        }
        distanceTo([lat, lng]) {
          return Math.hypot(lat - this.lat, lng - this.lng) * 100000;
        }
      };
      Object.assign(window.map, {
        fire: (event, data) => drawn.push([event, data]),
        hasLayer: () => false,
        addLayer: sinon.spy(),
        fitBounds: sinon.spy(),
      });
      const style = document.head.appendChild(document.createElement('style'));
      style.textContent = '#bkmrksAutoDrawer .bookmarkFolder div { display: none; } #bkmrksAutoDrawer .bookmarkFolder#idOthers div { display: block; }';
    });

    const open = () => {
      bookmarks.dialogDrawer();
      const options = window.dialog.firstCall.args[0];
      const content = document.body.appendChild(document.createElement('div'));
      content.innerHTML = options.html();
      return options;
    };

    it('opens a dialog of the portals', () => {
      const options = open();
      expect(options).to.include({ dialogClass: 'ui-dialog-autodrawer', id: 'plugin-bookmarks-move-bookmark', title: 'Bookmarks - Auto Draw' });
      expect(Object.keys(options.buttons)).to.deep.equal(['DRAW', 'DRAW&VIEW']);
      expect(shape(document.getElementById('bkmrksAutoDrawer').outerHTML)).to.equal(
        '<div id="bkmrksAutoDrawer"><label style="margin-bottom: 9px; display: block;">' +
          '<input style="vertical-align: middle;" type="checkbox" id="bkmrkClearSelection" checked=""> Clear selection after drawing</label>' +
          '<p style="margin-bottom:9px;color:red">You must select 2 or 3 portals!</p><div>' +
          '<div class="bookmarkFolder" id="f2"><a class="folderLabel">Farm</a><div>' +
          '<a class="bkmrk" id="p2" data-latlng="[5,6]">Statue</a><a class="bkmrk" id="p3" data-latlng="[7,8]">Tower</a></div></div>' +
          '<div class="bookmarkFolder" id="idOthers"><a class="folderLabel">Others</a><div><a class="bkmrk" id="p1" data-latlng="[3,4]">Fountain</a></div></div>' +
          '</div></div>'
      );
    });

    it('opens and closes a folder', () => {
      open();
      const folder = document.querySelector('#bkmrksAutoDrawer [id="f2"] > div');
      expect(view.getComputedStyle(folder).display).to.equal('none');
      click(document.querySelector('#bkmrksAutoDrawer [id="f2"] .folderLabel'));
      expect(folder.style.display).to.equal('block');
      click(document.querySelector('#bkmrksAutoDrawer [id="f2"] .folderLabel'));
      expect(folder.style.display).to.equal('none');
      click(document.querySelector('#bkmrksAutoDrawer [id="f2"] .folderLabel'));
      expect(folder.style.display).to.equal('block');
    });

    it('tells the distances between the portals selected', () => {
      open();
      const select = (id) => {
        const link = document.querySelector(`#bkmrksAutoDrawer [id="${id}"]`);
        click(link);
        click(link.closest('#bkmrksAutoDrawer > div'));
      };
      const text = () => document.querySelector('#bkmrksAutoDrawer p');

      select('p2');
      expect(document.querySelector('#bkmrksAutoDrawer [id="p2"]').className).to.equal('bkmrk selected');
      expect(text().innerHTML).to.equal('You must select 2 or 3 portals!');
      expect(text().style.color).to.equal('red');

      select('p3');
      expect(text().innerHTML).to.equal('Distance between portals: <em data-popover="Long distance link" class="help longdistance">282843m</em>');
      expect(text().style.color).to.equal('');

      select('p1');
      expect(text().innerHTML).to.equal(
        'Distances: <em data-popover="Long distance link" class="help longdistance">282843m</em>, ' +
          '<em data-popover="Long distance link" class="help longdistance">565685m</em>, ' +
          '<em data-popover="Long distance link" class="help longdistance">282843m</em>'
      );

      select('p3');
      expect(text().innerHTML).to.equal('Distance between portals: <em data-popover="Long distance link" class="help longdistance">282843m</em>');
    });

    it('draws a line or a triangle between the portals selected', () => {
      const options = open();
      const select = (id) => document.querySelector(`#bkmrksAutoDrawer [id="${id}"]`).classList.add('selected');
      select('p2');
      options.buttons.DRAW();
      expect(drawn).to.deep.equal([]);

      select('p3');
      document.getElementById('bkmrkClearSelection').checked = false;
      options.buttons.DRAW();
      expect(drawn).to.have.lengthOf(1);
      expect(drawn[0][0]).to.equal('draw:created');
      expect(drawn[0][1].layerType).to.equal('polyline');
      expect(drawn[0][1].layer).to.deep.include({
        type: 'line',
        latlngs: [
          [5, 6],
          [7, 8],
        ],
        options: { line: 1 },
      });
      expect(window.map.addLayer.calledOnceWith(window.plugin.drawTools.drawnItems)).to.be.true;
      expect(window.map.fitBounds.called).to.be.false;
      expect(document.querySelectorAll('#bkmrksAutoDrawer a.bkmrk.selected')).to.have.lengthOf(2);

      select('p1');
      document.getElementById('bkmrkClearSelection').checked = true;
      options.buttons['DRAW&VIEW']();
      expect(drawn[1][1].layerType).to.equal('polygon');
      expect(drawn[1][1].layer.latlngs).to.deep.equal([
        [5, 6],
        [7, 8],
        [3, 4],
      ]);
      expect(window.map.fitBounds.calledOnceWith('polygon bounds')).to.be.true;
      expect(document.querySelectorAll('#bkmrksAutoDrawer a.bkmrk.selected')).to.have.lengthOf(0);
    });

    it('asks for Draw Tools, and hides all buttons but the first', () => {
      delete window.plugin.drawTools;
      document.body.insertAdjacentHTML(
        'beforeend',
        '<div class="ui-dialog-autodrawer"><div class="ui-dialog-buttonset"><button class="ui-button">a</button><button class="ui-button">b</button>' +
          '<button class="ui-button" style="display: inline">c</button></div></div>'
      );
      expect(bookmarks.dialogLoadList()).to.equal('The "<a href="@url_homepage@" target="_BLANK"><strong>Draw Tools</strong></a>" plugin is required.</span>');
      expect([...document.querySelectorAll('.ui-button')].map((button) => button.style.display)).to.deep.equal(['', 'none', 'none']);
    });
  });

  describe('on a smartphone', () => {
    beforeEach(() => boot({ smart: true, appPanes: true, box: { show: 1, page: 1, pos: { x: 1, y: 2 } } }));

    it('hides the box in a pane of the app, with the move button, on the page left', () => {
      const box = document.getElementById('bookmarksBox');
      expect(box.style.display).to.equal('none');
      expect(box.style.top).to.equal('');
      expect($.fn.draggable.called).to.be.false;
      expect(window.app.addPane.calledOnceWith('plugin-bookmarks', 'Bookmarks', 'bookmark')).to.be.true;
      expect(hook('paneChanged')).to.deep.equal([bookmarks.onPaneChanged]);
      expect(document.querySelector('#bookmarksBox #topBar').lastElementChild.id).to.equal('bookmarksMove');

      bookmarks.onPaneChanged('plugin-bookmarks');
      expect(box.style.display).to.equal('');
      bookmarks.onPaneChanged('map');
      expect(box.style.display).to.equal('none');
    });

    it('shows the map again when a bookmark is opened, and has move buttons', () => {
      click(document.querySelector('#m2 .bookmarksLink'));
      expect(window.show.calledOnceWith('map')).to.be.true;
      click(document.querySelector('#p1 .bookmarksLink'));
      expect(window.show.calledTwice).to.be.true;
      expect(IITC.portal.zoomToAndShow.calledOnceWith('g1', [3, 4])).to.be.true;

      const move = document.querySelector('#p2 .bookmarksMoveIn');
      expect(move.textContent).to.equal('=');
      sinon.stub(bookmarks, 'dialogMobileSort');
      click(move);
      expect(bookmarks.dialogMobileSort.calledOnceWith('portals', move)).to.be.true;
    });

    it('shows the star in the status bar too, without its tooltip', () => {
      const clock = sinon.useFakeTimers();
      document.body.insertAdjacentHTML('beforeend', '<div id="updatestatus"><span>x</span></div><div id="portaldetails"><h3 class="title">t</h3></div>');
      window.selectedPortal = 'g1';
      bookmarks.onPortalSelected();
      clock.tick(0);
      const star = document.querySelector('#updatestatus').firstElementChild;
      expect(star.className).to.equal('bkmrksStar favorite');
      expect(star.hasAttribute('data-popover')).to.be.false;
      expect(document.querySelector('#portaldetails .bkmrksStar').dataset.popover).to.equal('Save this portal in your bookmarks [b]');
    });
  });

  describe('portals list', () => {
    let field;

    beforeEach(async () => {
      window.plugin.portalslist = { fields: [{ title: 'Portal Name' }] };
      await boot();
      field = window.plugin.portalslist.fields[0];
    });

    it('adds a first column with a star', () => {
      const cell = document.createElement('td');
      document.body.append(cell);
      const portal = { options: { guid: 'g2' } };
      field.format(cell, portal, 'g2');

      expect(field.title).to.equal('');
      expect(field.value(portal)).to.equal('g2');
      expect(cell.outerHTML).to.equal('<td class="portal-list-bookmark favorite" data-list-bookmark="g2"><iitc-icon filled="">star</iitc-icon></td>');
      expect([field.sort('g2', 'g9'), field.sort('g9', 'g2'), field.sort('g9', 'g8')]).to.deep.equal([1, -1, 0]);

      const other = document.createElement('td');
      field.format(other, {}, 'g9');
      expect(other.className).to.equal('portal-list-bookmark');
    });

    it('bookmarks a portal from its star, and takes it out again', () => {
      const cell = document.body.appendChild(document.createElement('td'));
      const marker = { options: { guid: 'g9', data: { title: 'New' } }, getLatLng: () => ({ lat: 1, lng: 2 }) };
      field.format(cell, marker, 'g9');
      sinon.stub(bookmarks, 'refreshBkmrks');

      cell.firstChild.dispatchEvent(new view.MouseEvent('click'));
      expect(bookmarks.findByGuid('g9')).to.exist;
      // the hook of the list, the last one setup adds
      hook('pluginBkmrksEdit').at(-1)(window.runHooks.lastCall.args[1]);
      expect(cell.className).to.equal('portal-list-bookmark favorite');

      cell.firstChild.dispatchEvent(new view.MouseEvent('click'));
      expect(bookmarks.findByGuid('g9')).to.be.undefined;
      hook('pluginBkmrksEdit').at(-1)({ target: 'portal', guid: 'g9' });
      expect(cell.className).to.equal('portal-list-bookmark');
    });

    it('marks every star again after a sync', () => {
      const cells = ['g1', 'g9'].map((guid) => {
        const cell = document.body.appendChild(document.createElement('td'));
        cell.className = 'portal-list-bookmark favorite';
        cell.setAttribute('data-list-bookmark', guid);
        return cell;
      });
      hook('pluginBkmrksSyncEnd').at(-1)({ target: 'all', action: 'sync' });
      expect(cells.map((cell) => cell.className)).to.deep.equal(['portal-list-bookmark favorite', 'portal-list-bookmark']);
    });
  });
});
