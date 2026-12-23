// Exercises the actual built plugin using an isolated host; no Vault or network access.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const bundle = fs.readFileSync('main.js', 'utf8');

function host() {
  const timers = new Map();
  let nextId = 1;
  class Empty {}
  class TFile { constructor(path) { this.path = path; } }
  const module = { exports: {} };
  const window = {
    setTimeout: (callback, delay) => { const id = nextId++; timers.set(id, { callback, delay }); return id; },
    clearTimeout: id => timers.delete(id),
    setInterval: (callback, delay) => { const id = nextId++; timers.set(id, { callback, delay, interval: true }); return id; },
    clearInterval: id => timers.delete(id),
  };
  vm.runInNewContext(bundle, { module, exports: module.exports, require: () => ({ Plugin: Empty, AbstractInputSuggest: Empty, PluginSettingTab: Empty, Modal: Empty, TFile }), window, console, TextEncoder, Date, Intl });
  const plugin = new module.exports.default();
  plugin.settings = { ...plugin.settings, isPeriodicSaveEnabled: true };
  plugin.syncReadinessService = { evaluate: () => ({ ready: true }) };
  plugin.saveSettings = async () => {};
  plugin.indexReady = true;
  let tasks = [], next = 'first';
  plugin.taskIndexService = {
    invalidateFile: () => {},
    removeFile: () => {},
    renameFile: async () => {},
    getAllTasks: () => tasks,
    getIndexStats: () => ({}),
    indexFile: async file => { tasks = [{ sourceKey: file.path + ':' + next, body: '' }]; },
  };
  const events = new Map();
  plugin.registerEvent = () => {};
  plugin.app = { vault: { on: (name, callback) => events.set(name, callback) }, metadataCache: { on: () => {} } };
  plugin.registerVaultEvents();
  async function tick(delay) {
    for (const [id, timer] of [...timers]) if (timer.delay === delay) { if (!timer.interval) timers.delete(id); timer.callback(); }
    for (let i = 0; i < 12; i++) await Promise.resolve();
  }
  return { plugin, timers, events, TFile, tick, setNext: value => { next = value; } };
}

test('source modify automatically syncs changed task once, repeated unchanged events do not upload', async () => {
  const h = host();
  let uploads = 0;
  h.plugin.saveCalendar = async () => { uploads++; };
  const file = new h.TFile('Inbox/todo.md');
  h.events.get('modify')(file);
  h.events.get('modify')(file);
  await h.tick(250);
  assert.equal(uploads, 0);
  await h.tick(1200);
  assert.equal(uploads, 1);
  h.events.get('modify')(file);
  await h.tick(250); await h.tick(1200);
  assert.equal(uploads, 1);
  h.setNext('second'); h.events.get('modify')(file);
  await h.tick(250); await h.tick(1200);
  assert.equal(uploads, 2);
});

test('sync waits for an already active source read before exporting', async () => {
  const h = host();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const indexFile = h.plugin.taskIndexService.indexFile;
  h.plugin.taskIndexService.indexFile = async file => { await gate; await indexFile(file); };
  let exported = false;
  h.plugin.syncService = { sync: async tasks => {
    assert.equal(tasks[0].sourceKey, 'Inbox/todo.md:first');
    exported = true;
    return { preview: { exportedTaskCount: 1 }, destinations: ['test'], destinationResults: [] };
  } };
  h.plugin.updateFileInIndex(new h.TFile('Inbox/todo.md'));
  const reading = h.plugin.flushPendingFileUpdates();
  const syncing = h.plugin.saveCalendar();
  await Promise.resolve(); assert.equal(exported, false);
  release(); await reading; await syncing;
  assert.equal(exported, true);
});

test('failed reads preserve failed and remaining files and bounded retry succeeds', async () => {
  const h = host();
  const indexed = [];
  let fail = true;
  h.plugin.taskIndexService.indexFile = async file => {
    if (fail) { fail = false; throw new Error('temporary read failure'); }
    indexed.push(file.path);
  };
  h.plugin.updateFileInIndex(new h.TFile('one.md'));
  h.plugin.updateFileInIndex(new h.TFile('two.md'));
  await assert.rejects(h.plugin.flushPendingFileUpdates(), /temporary read failure/);
  assert.deepEqual([...h.plugin.pendingFileUpdates.keys()], ['one.md', 'two.md']);
  await h.tick(500);
  assert.deepEqual(indexed, ['one.md', 'two.md']);
  assert.equal(h.plugin.pendingFileUpdates.size, 0);
});

test('auto-sync disabled preference and unload both prevent change upload', async () => {
  const h = host();
  let uploads = 0;
  h.plugin.saveCalendar = async () => { uploads++; };
  h.plugin.settings.isPeriodicSaveEnabled = false;
  h.plugin.updateFileInIndex(new h.TFile('todo.md'));
  await h.tick(250); await h.tick(1200);
  assert.equal(uploads, 0);
  h.plugin.settings.isPeriodicSaveEnabled = true;
  h.setNext('second'); h.plugin.updateFileInIndex(new h.TFile('todo.md'));
  await h.tick(250); h.plugin.onunload(); await h.tick(1200);
  assert.equal(uploads, 0);
});

test('source updates arriving during identity persistence are drained before export', async () => {
  const h = host();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  h.plugin.saveSettings = async () => { await gate; };
  h.plugin.updateFileInIndex(new h.TFile('first.md'));
  const reading = h.plugin.flushPendingFileUpdates();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  h.plugin.updateFileInIndex(new h.TFile('second.md'));
  let source;
  h.plugin.syncService = { sync: async tasks => {
    source = tasks[0].sourceKey;
    return { preview: { exportedTaskCount: 1 }, destinations: ['test'], destinationResults: [] };
  } };
  const syncing = h.plugin.saveCalendar();
  release(); await reading; await syncing;
  assert.equal(source, 'second.md:first');
  assert.equal(h.plugin.pendingFileUpdates.size, 0);
});

test('startup read failure retains timer, retries complete rebuild before upload, and unload suppresses late upload', async () => {
  const h = host();
  const p = h.plugin;
  let layoutReady, rebuilds = 0, uploads = 0;
  p.indexReady = false;
  p.loadData = async () => ({ isPeriodicSaveEnabled: true });
  p.saveData = async () => {};
  p.registerUi = p.registerCommands = p.registerVaultEvents = p.registerInterval = () => {};
  p.app = { vault: {}, metadataCache: {}, workspace: { onLayoutReady: callback => { layoutReady = callback; } } };
  await p.onload();
  p.taskIndexService = {
    rebuild: async () => { if (++rebuilds === 1) throw new Error('temporary startup read failure'); },
    getAllTasks: () => [], getIndexStats: () => ({}), getTaskIdentityState: () => ({}),
  };
  p.syncService = { sync: async () => {
    uploads++;
    return { preview: { exportedTaskCount: 0 }, destinations: ['isolated-test'], destinationResults: [] };
  } };
  layoutReady();
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal([...h.timers.values()].filter(timer => timer.interval).length, 1);
  assert.equal(uploads, 0);
  assert.equal(p.indexReady, false);
  assert.ok([...h.timers.values()].some(timer => timer.delay === 1000));
  await h.tick(1000);
  for (let i = 0; i < 60; i++) await Promise.resolve();
  assert.equal(rebuilds, 2);
  assert.equal(p.indexReady, true);
  assert.equal(uploads, 1);
  let release;
  p.activeIndexFlush = new Promise(resolve => { release = resolve; });
  const syncing = p.saveCalendar();
  await Promise.resolve(); p.onunload(); release(); await syncing;
  assert.equal(uploads, 1);
  assert.equal([...h.timers.values()].filter(timer => !timer.interval).length, 0);
});

test('failed deleted source read is never requeued for resurrection', async () => {
  const h = host();
  const file = new h.TFile('deleted.md');
  let reject;
  h.plugin.taskIndexService.indexFile = async () => { await new Promise((resolve, failed) => { reject = failed; }); };
  h.plugin.updateFileInIndex(file);
  const draining = h.plugin.flushPendingFileUpdates();
  h.plugin.removeFileFromIndex(file);
  reject(new Error('read failed after deletion'));
  await assert.rejects(draining, /read failed after deletion/);
  assert.equal(h.plugin.pendingFileUpdates.has('deleted.md'), false);
});
