import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const root = process.argv[2] || '_site';
const html = readFileSync(root + '/index.html', 'utf8');
function section(start, end) {
  const i = html.indexOf(start), j = html.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start);
  return html.slice(i, j);
}
const script = id => section('<script id="' + id + '">', '</script>').split('>').slice(1).join('>');
const production = [
  script('rev141-korea-date'), section('let calView=', 'function selectedText('),
  section('const SUMMER_DATA=', 'const ORDER='), section('function fmt(m)', 'function edgeSet('),
  script('khu-model')
].join('\n');
for (const id of ['watch','dialog','menu','model','control','number','list','location','stop','stamp']) {
  assert.equal(html.split('id="khu-' + id + '"').length, 2);
}
assert.match(readFileSync(root + '/sw.js','utf8'), /route-video-data\/[\s\S]{1,160}no-store/);
const kst = time => Date.parse('2026-12-' + time + ':00+09:00');
const base = kst('16T12:35');
let now = base;
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
const common = {Date:Clock, location:{search:''}, URLSearchParams};
const model = runInNewContext(production + '\nKhuArrival', common);
assert.ok(model.validPlate('0123'));
for (const bad of [1234, '123', '12345', '1가34', null]) assert.ok(!model.validPlate(bad));
for (const [time,no,expected] of [
  ['16T05:02',1,'07:30'], ['16T05:15',2,'07:45'], ['16T05:30',3,'08:10'],
  ['16T08:41',3,'11:10'], ['16T12:35',3,'15:10'], ['16T16:12',3,'18:50'],
  ['16T22:35',13,'내일 01:00'], ['17T00:25',13,'01:00'],
  ['19T05:45',3,'08:10'], ['25T05:51',3,'08:20']
]) {
  const t = kst(time);
  assert.equal(model.clock(model.scheduled(no,t).eta,t),expected,time);
}
assert.equal(model.scheduled(3,base).trip,3);
assert.equal(model.scheduled(13,kst('17T00:25')).previous,true);
assert.equal(model.scheduled(13,kst('19T13:00')),null);
assert.equal(model.scheduled(1,kst('16T23:00')),null);
assert.equal(model.remaining(base + 35 * 60000,base),'약 35분 후');
assert.equal(model.remaining(base,base),'도착 확인 중');

// Pin the test routes, independent of changes to the live lists during a Pages build.
const files = {};
for (const id of ['A','B']) {
  files[id] = JSON.parse(readFileSync(new URL('../route-video-data/' + id + '.json', import.meta.url)));
  files[id].observation = null;
  // The real observation is optional. Log availability without exposing plates.
  if (process.env.TZ === 'Asia/Seoul') {
    const snapshot = JSON.parse(readFileSync(root + '/route-video-data/' + id + '.json','utf8'));
    const checked = model.positions(id, snapshot, null, Date.now());
    console.log('1560' + id + ' GBIS snapshot:', checked
      ? checked.list.filter(bus => bus.eta).length + ' vehicles with gate estimates'
      : 'no fresh snapshot at build time');
  }
}
const stamp = at => new Date(at).toISOString();
const pos = (route,seq,vehicle='0123') => ({
  seq,vehicle,stationId:files[route].stops.find(s => s.seq === seq).id
});
const live = (route,buses,at=base) => ({route,at:stamp(at),buses});

for (const id of ['A','B']) {
  const file = files[id], gate = file.stops.at(-1).seq;
  const get = (buses,t=base) => model.positions(id,file,live(id,buses,t),base);
  assert.equal(file.stops.at(-1).number,'29038');
  assert.equal(get([pos(id,2)]).list[0].state,'출발 전');
  assert.equal(get([pos(id,4)]).list[0].state,'강남 경유');
  assert.equal(get([pos(id,gate)]).list[0].state,'정문 부근');
  assert.equal(get([pos(id,gate)]).list[0].eta,undefined);
  let last = Infinity;
  for (let seq=4; seq<gate; seq++) {
    const bus = get([pos(id,seq)]).list[0];
    assert.ok(bus.eta < last && bus.eta > base, id + ' stop ' + seq);
    last = bus.eta;
  }
  const b = pos(id,gate-4);
  const earlier = {...b,vehicle:'0124'};
  const result = get([earlier],base-60000);
  assert.equal(result.list[0].eta,get([b]).list[0].eta-60000);
  // One minute at the same stop must not push the estimate back by a minute.
  assert.equal(get([earlier]).list[0].eta,result.list[0].eta);
  assert.equal(result.list[0].state,'경희대 방면');
  assert.equal(get([b],base-180001),null);
  assert.equal(get([b],base+60001),null);
  assert.equal(get([]).matches.size,0);
  assert.equal(get([b,b]).matches.get('0123'),null);
  assert.equal(get([{...b,stationId:1}]).list.length,0);
  assert.equal(get([{...b,seq:600}]).list.length,0);
  assert.equal(model.positions(id,file,live(id==='A'?'B':'A',[b]),base),null);
  const snapshot = {...file,observation:{at:stamp(base-45000),buses:[{seq:b.seq,vehicle:b.vehicle}]}};
  assert.equal(model.positions(id,snapshot,null,base).list[0].vehicle,'0123');
  assert.equal(model.positions(id,snapshot,live(id,[]),base).list.length,0);
  assert.equal(model.positions(id,snapshot,null,base+180000),null);
}

// Exercise the embedded controller with out-of-order HTTP results and a hidden tab.
const nodes = new Map(), storage = new Map(), calls = [], handlers = {};
class Element {
  constructor() { this.children=[]; this.dataset={}; this.events={}; }
  addEventListener(k,f) { this.events[k]=f; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children=items; }
  setAttribute() {} toggleAttribute() {} focus() {}
  showModal() { this.open=true; }
  close() { this.open=false; }
  click() { this.events.click(); }
}
const node = id => {
  if (!nodes.has(id)) nodes.set(id,new Element());
  return nodes.get(id);
};
const $ = id => node('khu-'+id);
const listen = (type,fn) => { handlers[type]=fn; };
const document = {getElementById:node,createElement:()=>new Element(),addEventListener:listen,hidden:false};
let tick, release;
let responseA = new Promise(resolve => {release=resolve;});
let responseB = live('B',[pos('B',93)]);
const settle = () => new Promise(resolve => setImmediate(resolve));
const navigator = {onLine:true};
const fetch = async (url,options) => {
  calls.push(url);
  assert.equal(options.cache,'no-store');
  const id = /([AB])(?:\.json)?$/.exec(url)[1];
  const data = url.endsWith('.json') ? files[id] : id==='A' ? responseA : responseB;
  return {ok:true, json:async()=>data};
};
const key = '1560-khu-vehicle-v1';
const context = {...common, document, navigator, window:{addEventListener:listen}, setTimeout,clearTimeout,
  fetch, AbortController, rev63SelectedBus:()=> '3', setInterval:fn=>{tick=fn;},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
runInNewContext(production + '\n' + script('khu-control'),context);
assert.equal($('time').textContent,'15:10');
assert.equal($('location').hidden,true,'A duty number alone cannot identify the current stop');
assert.equal(calls.length,0);
$('watch').click();
$('B').click();
await settle();
assert.equal($('list').children.length,1);
$('list').children[0].click();
assert.deepEqual(JSON.parse(storage.get(key)),{route:'B',vehicle:'0123'});
const expected = $('time').textContent;
assert.match(expected,/^12:\d\d$/);
assert.equal($('location').hidden,false);
assert.equal($('stop').textContent,'서천마을3단지');
assert.equal($('source').textContent,'현재 위치');
assert.equal($('stamp').textContent,'12:35 기준');
release(live('A',[pos('A',2)]));
await settle();
assert.equal($('time').textContent,expected);
assert.equal($('bus').textContent,'1560B · 0123호');
assert.equal($('stop').textContent,'서천마을3단지','A late response from A cannot replace the B stop');
document.hidden=true;
now+=40000;tick();
assert.equal(calls.length,4);
document.hidden=false;
responseB=live('B',[],now);
handlers.visibilitychange();
await settle();
assert.equal($('time').textContent,'');
assert.equal($('left').textContent,'운행 정보 없음');
assert.equal($('stop').textContent,'');
assert.equal($('location').hidden,true);
$('watch').click();
$('number').value='1';
$('form').events.submit({preventDefault(){}});
assert.equal($('error').hidden,false);
$('number').value='0987';
$('form').events.submit({preventDefault(){}});
assert.equal($('bus').textContent,'1560B · 0987호');
now+=30000;
responseB=live('B',[pos('B',80,'0987')],now);
tick(); await settle();
assert.ok($('time').textContent);
assert.equal($('stop').textContent,files.B.stops[79].name);
now+=30000;
responseB=live('B',[pos('B',95,'0987')],now);
tick(); await settle();
assert.equal($('stop').textContent,files.B.stops[94].name);
assert.equal($('stamp').textContent,'12:36 기준');
navigator.onLine=false;handlers.offline();
assert.equal($('time').textContent,'');
assert.equal($('stop').textContent,'');
assert.equal($('left').textContent,'인터넷 연결 필요');
navigator.onLine=true;now+=180001;handlers.online();await settle();
assert.equal($('time').textContent,'');
assert.equal($('left').textContent,'위치 갱신 지연');
assert.equal($('location').hidden,true);
$('watch').click();$('A').click();await settle();
responseA=live('A',[pos('A',68,'4321')],now);
$('refresh').click();await settle();
$('list').children[0].click();
assert.equal($('bus').textContent,'1560A · 4321호');
assert.equal($('stop').textContent,'상미마을.신갈오거리.롯데캐슬레이시티');
assert.equal($('location').hidden,false);
const observed=$('stamp').textContent;
responseA=null;
now+=30000;tick();await settle();
assert.equal($('source').textContent,'최근 위치');
assert.equal($('stamp').textContent,observed,'A failed check must not advance the observation time');
now+=151000;tick();await settle();
assert.equal($('location').hidden,true,'Do not show a location more than three minutes old');
assert.equal($('stamp').textContent,'');
$('watch').click();$('clear').click();
assert.ok(!storage.has(key));
assert.equal($('location').hidden,true);
assert.equal($('stop').textContent,'');
assert.equal($('time').textContent,'15:10');
assert.ok(calls.every(url=>!url.includes('0123')&&!url.includes('0987')));
console.log('Rev220: both routes, plate selection, stale data, resume, duty rows and KST rollover passed ('+process.env.TZ+')');
