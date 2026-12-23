import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {boot, key, html, assetRoot} from './test_rev216_harness.mjs';

// ---- Departures delayed by charging ----
const slot = Date.parse('2026-11-11T08:00:00+09:00'), minute = 60000;
const holdKey = '1560-departure-hold-v1', logKey = '1560-departure-log-v1';
const start = (at, storage = {}) => {
  const app = boot(storage, at);
  app.node('tripLateDialog').showModal = function () { this.open = true; };
  app.node('tripLateDialog').close = function () { this.open = false; };
  return {app, storage, trip:() => JSON.parse(storage[key]), log:() => JSON.parse(storage[logKey] || '[]')};
};
{
  const {app, storage, trip, log} = start(slot + 12 * minute);
  app.reserve('8:00', 'weekday', 1);
  assert.equal(app.node('tripLateDialog').open, true, 'A recent slot asks instead of reserving another day');
  assert.equal(storage[key], undefined);
  app.click('tripLateClose');
  assert.equal(storage[key], undefined, 'Closing changes nothing');
  app.reserve('8:00', 'weekday', 1);
  app.click('tripLateNow');
  assert.equal(trip().startedAt, slot + 12 * minute);
  assert.equal(trip().scheduled, undefined);
  assert.deepEqual(log(), [{plannedAt:slot, actualAt:slot + 12 * minute, busNo:1, delayMin:12}]);
}
{
  const {app, trip} = start(slot + 5 * minute);
  app.reserve('8:00', 'weekday', 1); app.click('tripLateOnTime');
  assert.equal(trip().startedAt, slot);
  assert.equal(app.elapsed(), '00:05:00');
}
{
  const {app, trip} = start(slot + 5 * minute);
  app.reserve('8:00', 'weekday', 1); app.click('tripLateNext');
  assert.equal(trip().startedAt, slot + 1440 * minute);
  assert.equal(trip().scheduled, true);
}
{
  const old = {startedAt:slot - 300 * minute, arrivedAt:slot - 150 * minute};
  const {app, storage, trip, log} = start(slot - minute, {[key]:JSON.stringify({version:1, ...old, history:[old]})});
  app.reserve('8:00', 'weekday', 1);
  app.click('tripChargeHold');
  app.at(slot + 15 * minute);
  assert.equal(app.node('tripTimer').dataset.state, 'scheduled', 'A held bus must not start by itself');
  assert.equal(app.node('tripStatus').textContent, '충전 대기 · 15분 지연');
  assert.equal(app.node('tripDepart').textContent, '지금 출발');
  const reopened = start(slot + 16 * minute, storage);
  assert.equal(reopened.app.node('tripStatus').textContent, '충전 대기 · 16분 지연');
  reopened.app.click('tripDepart');
  assert.equal(trip().startedAt, slot + 16 * minute);
  assert.deepEqual(trip().history, [old], 'Completed runs are preserved');
  assert.equal(log()[0].delayMin, 16);
  assert.equal(storage[holdKey], undefined);
}
{
  const {app, storage, trip} = start(slot - minute);
  app.reserve('8:00', 'weekday', 1); app.click('tripChargeHold'); app.click('tripChargeHold');
  app.at(slot + 1000);
  assert.equal(trip().scheduled, undefined, 'Released holds keep the automatic departure');
  app.at(slot + 9 * minute);
  app.reserve('8:00', 'weekday', 1); app.click('tripLateNow');
  assert.equal(trip().startedAt, slot + 9 * minute, 'Correct an automatic start that never moved');
  assert.equal(storage[holdKey], undefined);
}
{
  const {app, storage} = start(slot - minute);
  app.reserve('8:00', 'weekday', 1); app.click('tripChargeHold');
  app.at(slot + 20 * minute); app.click('tripChargeHold');
  assert.equal(JSON.parse(storage[key]), null, 'An overdue hold can be cancelled without inventing a run');
}

// ---- Vehicle estimates ----
const section = (from, to) => {
  const i = html.indexOf(from), j = html.indexOf(to, i + from.length);
  assert.ok(i >= 0 && j > i, from);
  return html.slice(i, j);
};
const script = id => section('<script id="' + id + '">', '</script>').split('>').slice(1).join('>');
const model = vm.runInNewContext([script('rev141-korea-date'), section('let calView=', 'function selectedText('),
  section('const SUMMER_DATA=', 'const ORDER='), section('function fmt(m)', 'function edgeSet('),
  script('khu-model')].join('\n') + '\nKhuArrival', {Date, location:{search:''}, URLSearchParams});
for (const id of ['A', 'B']) {
  const file = JSON.parse(readFileSync(new URL('../route-video-data/' + id + '.json', import.meta.url)));
  file.observation = null;
  const gate = file.stops.length - 1, base = Date.parse('2026-12-16T12:00:00+09:00');
  const at = (index, minutes) => {
    const t = base + minutes * minute, stop = file.stops[index];
    return model.positions(id, file, {route:id, at:new Date(t).toISOString(),
      buses:index < 0 ? [] : [{seq:stop.seq, stationId:stop.id, vehicle:'0123'}]}, t);
  };
  const eta = (index, minutes) => at(index, minutes).matches.get('0123').eta;
  const first = eta(gate - 10, 0);
  assert.equal(eta(gate - 10, 1), first);
  assert.ok(eta(gate - 10, 9) >= base + 9 * minute + minute, 'Never estimate an arrival in the past');
  at(gate - 1, 12);
  assert.equal(at(-1, 13).arrivals.get('0123'), base + 13 * minute, 'Estimate arrival after the last stop');
  assert.equal(at(-1, 20).arrivals.get('0123'), base + 13 * minute, 'Keep the first missing time');
  assert.equal(at(-1, 24).arrivals.size, 0, 'Expire after ten minutes');
  at(gate - 1, 30); at(-1, 31);
  assert.equal(at(gate - 1, 32).arrivals.size, 0, 'A returning vehicle has not arrived');
  assert.equal(at(-1, 36).arrivals.size, 0, 'A long gap cannot give an arrival time');
  at(gate - 5, 50);
  assert.equal(at(-1, 51).arrivals.size, 0, 'Losing a bus elsewhere is not an arrival');
}
assert.ok(html.includes("left = '정문 도착 추정'"));

// ---- Offline worker ----
const worker = readFileSync(assetRoot + '/sw.js', 'utf8');
const page = text => new Response(text, {headers:{'content-type':'text/html'}});
function serve(fetch, missing = () => false) {
  const stores = new Map(), events = {}, timers = [], scope = 'https://example.test/app/';
  const url = value => new URL(value.url || value, scope).href;
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    const cache = {
      async add(path) { if (missing(path)) throw new TypeError('missing'); store.set(url(path), page('saved')); },
      async addAll(paths) { if (paths.some(missing)) throw new TypeError('missing'); for (const path of paths) await cache.add(path); },
      async put(request, response) { store.set(url(request), response); },
      async match(request) { return store.get(url(request))?.clone(); }
    };
    return cache;
  };
  const self = {location:new URL(scope), registration:{scope}, clients:{claim() {}}, skipped:false,
    skipWaiting() { this.skipped = true; }, addEventListener(name, run) { events[name] = run; }};
  vm.runInNewContext(worker, {self, fetch, URL, Response, Headers, Promise, setTimeout:run => timers.push(run),
    Request:class { constructor(target) { this.url = url(target); } },
    caches:{open, keys:async () => [...stores.keys()], delete:async name => stores.delete(name)}});
  const install = () => { let work; events.install({waitUntil(p) { work = p; }}); return work; };
  const navigate = () => {
    let answer; const pending = [];
    events.fetch({request:{method:'GET', mode:'navigate', url:scope}, respondWith(p) { answer = p; }, waitUntil(p) { pending.push(p); }});
    return {answer, pending};
  };
  return {self, stores, timers, install, navigate};
}
const settle = () => new Promise(resolve => setImmediate(resolve));
{
  const app = serve(null, path => path.includes('bird.mp3'));
  await app.install();
  const [saved] = app.stores.values();
  assert.ok(saved.has('https://example.test/app/index.html') && saved.size > 15, 'One missing sound keeps the rest');
}
{
  const app = serve(null, path => path === './index.html');
  await assert.rejects(app.install(), /missing/);
  assert.equal(app.self.skipped, false, 'Keep the previous worker when the timetable is missing');
}
{
  let respond;
  const app = serve(() => new Promise(resolve => { respond = resolve; }));
  await app.install();
  const {answer, pending} = app.navigate();
  await settle();
  assert.equal(app.timers.length, 1);
  app.timers[0]();
  assert.equal(await (await answer).text(), 'saved', 'A stalled network opens the saved timetable');
  respond(page('new')); await Promise.all(pending); await settle();
  const [saved] = app.stores.values();
  assert.equal(await saved.get('https://example.test/app/index.html').clone().text(), 'new', 'A late page is ready next time');
}
{
  const app = serve(async () => new Response('down', {status:503}));
  await app.install();
  assert.equal(await (await app.navigate().answer).text(), 'saved');
}
{
  const app = serve(async () => { throw new TypeError('offline'); });
  await app.install();
  assert.equal(await (await app.navigate().answer).text(), 'saved');
}
{
  const app = serve(async () => page('new'));
  await app.install();
  assert.equal(await (await app.navigate().answer).text(), 'new', 'A healthy network still wins');
}
console.log('Rev224: charging delays, gate arrival estimates and resilient offline timetable passed');
