import { describe, it, before } from 'mocha';
import { expect } from 'chai';
import { existsSync, readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';

/* eslint-disable no-unused-expressions */

/**
 * Boundary of the Leaflet file classes of utils_file: L.FileReader and L.FileListLoader, their factories and
 * events, with the real Leaflet. Baseline: upstream (see ./deviations.js).
 *
 * The module runs in a DOM of its own, with Leaflet, as the core runs it (test/utils_file.spec.js loads it
 * against the stub `L` for IITC.utils).
 */

let L;
let win;

const source = () => {
  const base = new URL('../../core/code/utils_file', import.meta.url);
  const ts = new URL(`${base.href}.ts`);
  const file = existsSync(ts) ? ts : new URL(`${base.href}.js`);
  return transformSync(readFileSync(file, 'utf8'), { loader: 'ts', target: 'es2022' }).code;
};

before(() => {
  // Leaflet warns of the listener store the reader passes to `on` (`this._events`), as upstream does
  const virtualConsole = new VirtualConsole();
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  win = dom.window;
  win.eval(readFileSync(new URL('../../core/external/leaflet-src.js', import.meta.url), 'utf8'));
  win.IITC = { utils: {} };
  win.warnings = [];
  win.eval(`(function () { var log = { warn: function () { warnings.push(Array.from(arguments)); } };\n${source()}\n})();`);
  L = win.L;
});

const file = (name, text) => new win.File([text], name, { type: 'text/plain' });

// the events of a reader, until loadend
const events = (reader) =>
  new Promise((resolve) => {
    const seen = [];
    for (const type of ['loadstart', 'progress', 'load', 'error', 'loadend']) {
      reader.on(type, (e) => {
        seen.push(type);
        if (type === 'loadend') resolve({ seen, e });
      });
    }
  });

describe('boundary: L.FileReader', () => {
  it('is a Leaflet class, with its factory', () => {
    expect(L.FileReader.prototype).to.be.an.instanceof(L.Evented);
    expect(L.FileReader.prototype.options).to.deep.equal({ readAs: 'readAsText' });
    expect(L.FileReader.prototype._eventTypes).to.deep.equal(['abort', 'error', 'load', 'loadstart', 'loadend', 'progress']);
    expect(L.fileReader()).to.be.an.instanceof(L.FileReader);
    expect(L.FileReader.loadFile).to.be.a('function');
  });

  it('reads a file as text, firing the events of FileReader with the reader and the file', async () => {
    const text = file('a.txt', 'hello');
    const reader = L.fileReader();
    const loaded = new Promise((resolve) => reader.on('load', resolve));
    const done = events(reader);
    expect(reader.read(text)).to.equal(reader);
    const e = await loaded;
    expect(e.type).to.equal('load');
    expect(e.file).to.equal(text);
    expect(e.reader).to.be.an.instanceof(win.FileReader);
    expect(e.reader.result).to.equal('hello');
    expect(e.originalEvent.type).to.equal('load');
    expect(e.target).to.equal(reader);
    const { seen } = await done;
    expect(seen[0]).to.equal('loadstart');
    expect(seen.slice(-2)).to.deep.equal(['load', 'loadend']);
  });

  it('reads with the method named in the options, or given alone', async () => {
    const reader = L.fileReader(null, 'readAsDataURL');
    expect(reader.options.readAs).to.equal('readAsDataURL');
    const loaded = new Promise((resolve) => reader.on('load', resolve));
    reader.read(file('a.txt', 'hi'));
    expect((await loaded).reader.result).to.match(/^data:text\/plain;base64,/);
    expect(L.fileReader(null, { readAs: 'readAsArrayBuffer' }).options.readAs).to.equal('readAsArrayBuffer');
  });

  it('reads at once a file given to the constructor', async () => {
    const reader = new L.FileReader();
    const loaded = new Promise((resolve) => reader.on('load', resolve));
    reader.read(file('b.txt', 'now'));
    expect((await loaded).reader.result).to.equal('now');
  });

  it('fires init before reading, and init:error when a handler throws, reading nothing', () => {
    const reader = L.fileReader();
    const seen = [];
    const text = file('c.txt', 'x');
    reader.on('init', (e) => {
      seen.push(['init', e.file]);
      throw new Error('refused');
    });
    reader.on('init:error', (e) => seen.push(['init:error', e.file, e.error.message]));
    expect(reader.read(text)).to.equal(reader);
    expect(seen).to.deep.equal([
      ['init', text],
      ['init:error', text, 'refused'],
    ]);
    expect(reader.reader).to.be.undefined;
  });

  it('logs an error of init nobody listens to', () => {
    const reader = L.fileReader();
    reader.on('init', () => {
      throw new Error('refused');
    });
    win.warnings.length = 0;
    reader.read(file('d.txt', 'x'));
    expect(win.warnings).to.have.length(1);
    expect(win.warnings[0][1]).to.equal('d.txt');
  });

  it('needs a file', () => {
    expect(() => L.fileReader().read()).to.throw('`file` arg required');
  });
});

describe('boundary: L.FileListLoader', () => {
  it('is a Leaflet class, with its factory', () => {
    expect(L.FileListLoader.prototype).to.be.an.instanceof(L.Evented);
    expect(L.FileListLoader.prototype._readerConstructor).to.equal(L.FileReader);
    expect(L.fileListLoader()).to.be.an.instanceof(L.FileListLoader);
    expect(L.FileListLoader.loadFiles).to.be.a('function');
    expect(() => L.fileListLoader().load()).to.throw('`fileList` arg required');
  });

  it('reads each file, firing their events on itself, then loaded', async () => {
    const files = [file('a.txt', 'A'), file('b.txt', 'B')];
    const loader = L.fileListLoader();
    const read = [];
    loader.on('load', (e) => read.push([e.file.name, e.reader.result]));
    const loaded = new Promise((resolve) => loader.on('loaded', resolve));
    expect(loader.load(files)).to.equal(loader);
    expect(loader._readers).to.have.length(2);
    await loaded;
    expect(read.sort()).to.deep.equal([
      ['a.txt', 'A'],
      ['b.txt', 'B'],
    ]);
  });

  it('lets the user pick files with a hidden input of the given options', () => {
    const clicked = [];
    const click = win.HTMLInputElement.prototype.click;
    win.HTMLInputElement.prototype.click = function () {
      clicked.push({ type: this.type, accept: this.accept, multiple: this.multiple, display: this.style.display, attached: this.isConnected });
    };
    try {
      expect(L.FileListLoader.loadFiles({ accept: '.json', multiple: true })).to.be.an.instanceof(L.FileListLoader);
      expect(L.FileReader.loadFile({ accept: '.txt' })).to.be.an.instanceof(L.FileReader);
    } finally {
      win.HTMLInputElement.prototype.click = click;
    }
    expect(clicked).to.deep.equal([
      { type: 'file', accept: '.json', multiple: true, display: 'none', attached: true },
      { type: 'file', accept: '.txt', multiple: false, display: 'none', attached: true },
    ]);
    expect(win.document.querySelector('input')).to.be.null;
  });
});
