import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
// Browser API doubles for the scripts extracted from the real Pages build.
// No production implementation or fixture copies are substituted.
export const assetRoot = process.argv[2] || '_site';
export const html = readFileSync(assetRoot + '/index.html', 'utf8');
const script = id => {
  const found = html.match(new RegExp('<script id="' + id + '"(?:[^>]*)>([\\s\\S]*?)<\\/script>'));
  if (!found) throw new Error('Missing built script: ' + id);
  return found[1];
};
const core = script('trip-records-core');
const code = script('rev189-trip-timer');
const dates = script('rev141-korea-date');
const distance = html.match(/function rev92DistanceMetres\(a,b\)\{[\s\S]*?\n\}/)?.[0];
if (!distance) throw new Error('Missing production distance function');
export const recordings = JSON.parse(script('tripVoiceAudio'));
export const key = 'bus1560-trip-timer-v1';
export const targetKey = key + '-custom-destination-v1';
export const base = Date.parse('2026-11-10T14:59:50Z');

export function boot(storage, initial = base, blocked = false, holidays = [], AudioContext, timetableRows = [], selected = '', mobile = {}, options = {}) {
  const nodes = new Map(), windowEvents = {}, documentEvents = {};
  let now = initial, interval, nextWatch = 0, nextFrame = 0;
  const frames = new Map(), watches = new Map(), slots = [], probes = [], writes = [];
  let rebuild = ()=>{};
  const addListener = (events,name,cb)=>{
    if (!events[name]) { const handlers=[]; const dispatch=(...args)=>{for (const handler of [...handlers]) handler(...args);}; dispatch.handlers=handlers; events[name]=dispatch; }
    events[name].handlers.push(cb);
  };
  class FakeNode {
    constructor(id='', tag='div') {
      this.id=id; this.tagName=tag.toUpperCase(); this.textContent=''; this.value=''; this.dataset={}; this.attrs={}; this.events={}; this.style={}; this.children=[]; this.hidden=false;
      this.clientWidth=420; this.clientHeight=380;
    }
    addEventListener(name,cb) { addListener(this.events,name,cb); }
    getAttribute(name) { return this.attrs[name] ?? null; }
    setAttribute(name,value) { this.attrs[name]=String(value); }
    removeAttribute(name) { delete this.attrs[name]; }
    appendChild(child) { child.parentNode=this; this.children.push(child); return child; }
    replaceChildren(...children) { this.children=[]; for (const child of children) this.appendChild(child); }
    add(child) { this.appendChild(child); }
    remove() { if(this.parentNode) this.parentNode.children=this.parentNode.children.filter(child=>child!==this); }
    closest(selector) { return selector==='button,a' && ['BUTTON','A'].includes(this.tagName) ? this : null; }
    setPointerCapture() {}
    releasePointerCapture() {}
    getBoundingClientRect() { return {left:0,top:0,width:this.clientWidth,height:this.clientHeight}; }
    focus() {}
    querySelectorAll() { return []; }
  }
  const node = id => {
    if (!nodes.has(id)) {
      const match = html.match(new RegExp('<([a-zA-Z0-9-]+)\\b([^>]*\\bid="'+id+'"[^>]*)>'));
      const item = new FakeNode(id,match?.[1] || 'div');
      if(match) {
        item.hidden=/\bhidden(?:\s|=|$)/.test(match[2]);
        item.disabled=/\bdisabled(?:\s|=|$)/.test(match[2]);
        item.value=/\bvalue="([^"]*)"/.exec(match[2])?.[1] || '';
      }
      if(id==='tripTargetRadius') item.value='10';
      nodes.set(id,item);
    }
    return nodes.get(id);
  };
  node('rows').querySelectorAll = () => slots;
  node('tripVoiceAudio').textContent = JSON.stringify(recordings);
  if(options.requireTarget) node('tripTimer').setAttribute('data-require-custom-target','');
  const navigator = {userAgent:mobile.prompt ? 'Android TripTimetable1560/1' : 'Android', geolocation:{
    watchPosition(success,error,config) { const id=++nextWatch; watches.set(id,{success,error,config}); return id; },
    clearWatch(id) { watches.delete(id); },
    getCurrentPosition(success,error,config) { probes.push({success,error,config}); }
  }};
  if(options.noGps) delete navigator.geolocation;
  class Clock extends Date { static now() { return now; } }
  const doc = {hidden:false, getElementById:node, querySelectorAll:()=>[], createElement:tag=>new FakeNode('',tag),
    addEventListener(name,cb) { addListener(documentEvents,name,cb); }};
  const context = {Date:Clock, document:doc, navigator,
    atob, crypto:webcrypto, DATA:Object.fromEntries(['weekday','saturday','sunday'].map(day=>[day,{rows:timetableRows}])),
    rev63SelectedBus:()=>selected,
    toMin:time=>time.split(':').map(Number).reduce((hour,minute)=>hour*60+minute),
    calendarInfo:date=>({holidays:holidays.includes(new Date(date.getTime()+32400000).toISOString().slice(0,10)) ? ['공휴일']:[]}),
    rev92DistanceMetres:(a,b)=>Math.hypot((a.latitude-b.latitude)*111195,(a.longitude-b.longitude)*88400),
    MutationObserver:class {constructor(callback) {rebuild=callback;} observe() {}},
    ResizeObserver:class {constructor(callback) {this.callback=callback;} observe() {}},
    Option:class extends FakeNode {constructor(text,value) {super('','option');this.textContent=text;this.value=value;}},
    window:{...mobile, AudioContext, addEventListener(name,cb) {addListener(windowEvents,name,cb);}},
    localStorage:{getItem(k) {if(blocked) throw Error('blocked');return storage[k] ?? null;},
      removeItem(k) {if(blocked) throw Error('blocked');delete storage[k];},
      setItem(k,value) {if(blocked) throw Error('blocked');storage[k]=value;writes.push({key:k,value});}},
    requestAnimationFrame(cb) {const id=++nextFrame;frames.set(id,cb);return id;},
    cancelAnimationFrame(id) {frames.delete(id);},
    setInterval(cb) {interval=cb;},
    console
  };
  vm.runInNewContext(dates+'\n'+distance+'\n'+core+'\n'+code,context,{filename:'actual-timer-template.js'});
  const flushFrames=()=>{for(const [id,cb] of [...frames]) {frames.delete(id);cb();}};
  return {node,doc,windowEvents,documentEvents,watches,probes,writes,storage,context,
    slot(time,day='weekday',busNo) {const button=node(day+' '+time+' '+busNo);button.dataset={tripTime:time,tripDay:day,tripBus:busNo};slots.push(button);rebuild();return button;},
    reserve(time,day='weekday',busNo) {documentEvents.click({target:{closest:()=>({dataset:{tripTime:time,tripDay:day,tripBus:busNo}})}});},
    fix(latitude,longitude,accuracy=10,timestamp=now) {for(const watch of [...watches.values()]) watch.success({coords:{latitude,longitude,accuracy},timestamp});},
    denied() {for(const watch of [...watches.values()]) watch.error({code:1});},
    at(value) {now=value;interval();flushFrames();},
    setClock(value) {now=value;},
    click(id) {const target=node(id);target.events.click?.({target,preventDefault(){}});documentEvents.click?.({target});flushFrames();},
    event(id,event,extra={}) {const target=node(id);target.events[event]?.({target,type:event,preventDefault(){},...extra});flushFrames();},
    flushFrames,
    elapsed() {return node('tripElapsed').textContent;},
    state() {return JSON.parse(storage[key] ?? 'null');},
    target() {return JSON.parse(storage[targetKey] ?? 'null');}
  };
}
