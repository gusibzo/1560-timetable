import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import vm from 'node:vm';
const root=process.argv[2]||'_site', html=readFileSync(root+'/index.html','utf8');
const code=html.match(/<script id="rev173-outdoor-script">([\s\S]*?)<\/script>/)[1];
assert.ok(html.indexOf('id="kmaInitialSnapshot"')<html.indexOf('id="rev173-outdoor-script"'));
assert.doesNotMatch(code,/open-meteo|displayOffsetC|timeout:20000|setTimeout\(load,800/);
let now=Date.parse('2026-10-28T21:40:00+09:00');
class Clock extends Date {constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const liveUrl='https://timetable-kma-feed.gusibzo.chatgpt.site/api/kma';
const publishedUrl='./weather/kma.json';
function fixture({embedded=true,delayedGps=false,delayedNetwork=false,denied=false,stale=false,coarse=false,stored=null,networkError=false,cells=[],latitude=37.21,longitude=127.06,accuracy=15,respond}={}) {
  const nodes=new Map(),requests=[],positions=[],events={},intervals=[],timers=[],pending=[];
  const node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',innerHTML:'',dataset:{},events:{},addEventListener(k,fn){this.events[k]=fn;},showModal(){this.open=true;},close(){this.open=false;},setAttribute(k,v){this[k]=v;}});return nodes.get(id);};
  const data={schema:1,source:'기상청 날씨누리',fetchedAt:now-(stale?46*60000:0),stations:[
    {id:'550',name:'오산',latitude:37.1693,longitude:127.05271,temperature:4.1,observedAt:now-10*60000}],
    cells,conditions:[{name:'수원',latitude:37.25746,longitude:126.983,description:'맑음',observedAt:now-40*60000}]};
  if(embedded)node('kmaInitialSnapshot').textContent=JSON.stringify(data);
  const position={coords:{latitude,longitude,accuracy},timestamp:now};
  vm.runInNewContext(code,{Date:Clock,Intl,Math,Number,Promise,AbortController,localStorage:{getItem(){return stored;},setItem(k,v){stored=v;}},
    setTimeout(fn,ms){timers.push([fn,ms]);return timers.length;},setInterval(fn,ms){intervals.push([fn,ms]);},clearTimeout(){},
    navigator:{geolocation:{getCurrentPosition(ok,err,opts){positions.push({ok,err,opts});if(denied)err({code:1});else if(coarse&&positions.length===1)ok({...position,coords:{...position.coords,accuracy:12000}});else if(!delayedGps)ok({...position,timestamp:now});}}},
    document:{hidden:false,getElementById:node,addEventListener(k,fn){events[k]=fn;}},
    window:{addEventListener(k,fn){events[k]=fn;}},
    fetch(url){requests.push(url);if (respond) return respond(url,data); if(networkError)return Promise.reject(Error('offline'));const response={ok:true,json:async()=>data};return delayedNetwork?new Promise(r=>pending.push(()=>r(response))):Promise.resolve(response);}});
  return {node,requests,positions,events,data,position,intervals,timers,stored:()=>stored,resolveNetwork:()=>pending.splice(0).forEach(resolve=>resolve())};
}
// A slow refresh request cannot hold up the first reading from embedded data.
const fast=fixture({delayedGps:true,delayedNetwork:true});
assert.equal(fast.positions[0].opts.enableHighAccuracy,false);
assert.equal(fast.positions[0].opts.maximumAge,60000);
assert.equal(fast.positions[0].opts.timeout,2500);
assert.equal(fast.requests.length,0);
fast.positions[0].ok(fast.position);await flush();
assert.equal(fast.node('outdoorTempValue').textContent,'4.1°C');
assert.match(fast.node('outdoorWeatherIcon').innerHTML,/fff3a3/);
assert.equal(fast.requests.length,1,'Refresh starts after the temperature is already visible');
assert.ok(fast.requests.every(url=>url.startsWith('https://timetable-kma-feed.gusibzo.chatgpt.site/api/kma')&&!url.includes('latitude')));
// Without embedded data, both requests begin together, not GPS then fetch.
const parallel=fixture({embedded:false,delayedGps:true,delayedNetwork:true});
assert.equal(parallel.positions.length,1);assert.deepEqual(parallel.requests,[liveUrl,publishedUrl]);
parallel.resolveNetwork();parallel.positions[0].ok(parallel.position);await flush();
assert.equal(parallel.node('outdoorTempValue').textContent,'4.1°C');
const retry=fixture({coarse:true});await flush();
assert.equal(retry.positions.length,2);assert.equal(retry.positions[1].opts.enableHighAccuracy,true);assert.equal(retry.positions[1].opts.timeout,5000);
assert.equal(retry.node('outdoorTempValue').textContent,'4.1°C');
const noPermission=fixture({denied:true});await flush();assert.equal(noPermission.node('outdoorTempValue').textContent,'--°C');
const old=fixture({stale:true});await flush();assert.equal(old.node('outdoorTempValue').textContent,'--°C');assert.match(old.node('outdoorTempBtn')['aria-label'],/자동 갱신/);
const cadence=fixture();await flush();assert.equal(cadence.intervals[0][1],300000);
const before=cadence.requests.length;
now+=299999;await cadence.events.pageshow();await flush();assert.equal(cadence.requests.length,before);
now+=1;await cadence.intervals[0][0]();await flush();assert.equal(cadence.requests.length,before+1,'Refresh the KMA feed at five minutes');
const delayed=fixture({delayedNetwork:true});await flush();
const openedAt=now;now+=2000;delayed.resolveNetwork();await flush();
const afterInitial=delayed.requests.length;now=openedAt+300000;
const refreshing=delayed.intervals[0][0]();await flush();
delayed.resolveNetwork();await refreshing;
assert.equal(delayed.requests.length,afterInitial+1,'A slow initial download must not postpone the first five-minute refresh to ten minutes');
console.log('Rev173 embedded startup avoids a blocking download; GPS/data requests run concurrently; short GPS fallback, stale data and denied permission passed');

// A permission failure offers a reason and a direct retry without auto-prompting.
assert.equal(noPermission.node('outdoorTempBtn').dataset.weatherState,'permission');
assert.ok(!noPermission.timers.some(t=>t[1]===15000));
noPermission.node('outdoorTempBtn').events.click({button:0,preventDefault(){}});
assert.equal(noPermission.node('weatherProblem').open,true);
assert.match(noPermission.node('weatherProblemText').textContent,/위치 권한/);
const attempts=noPermission.positions.length;
noPermission.node('weatherTryAgain').events.click();await flush();
assert.equal(noPermission.positions.length,attempts+1);
// Only public observations are cached, never the user's GPS coordinates.
assert.ok(cadence.stored());
const cache=JSON.parse(cadence.stored());assert.equal(cache.source,'기상청 날씨누리');
assert.equal(cache.coords,undefined);
const cached=fixture({embedded:false,stored:cadence.stored(),delayedNetwork:true});await flush();
assert.equal(cached.node('outdoorTempValue').textContent,'4.1°C');
// A transient first-load failure retries after 15 seconds, then 30 seconds.
const offline=fixture({embedded:false,networkError:true});await flush();
assert.equal(offline.node('outdoorTempValue').textContent,'--°C');
await offline.timers.find(t=>t[1]===15000)[0]();await flush();
assert.ok(offline.timers.some(t=>t[1]===30000));
console.log('Rev173 weather failure recovery, public-data cache, permission explanation and manual retry passed');

// The KMA home card and the physically nearest station can disagree.
const bora = {latitude:37.25,longitude:127.11};
const card = {x:62,y:120,temperature:5,observedAt:now-10*60000};
const cards = [card, {...card,x:61,temperature:-1.2}];
const local = fixture({...bora,cells:cards});await flush();
assert.equal(local.node('outdoorTempValue').textContent,'5.0°C');
assert.match(local.node('outdoorTempSource').textContent,/^동네 \d\d:\d\d$/);
assert.ok(local.requests.every(url => !/[?]/.test(url)));
const moved = fixture({latitude:37.25659,longitude:127.04224,cells:cards});await flush();
assert.equal(moved.node('outdoorTempValue').textContent,'-1.2°C');
const zero = fixture({...bora,cells:[{...card,temperature:0}]});await flush();
assert.equal(zero.node('outdoorTempValue').textContent,'0.0°C');
for (const opts of [{cells:[]}, {cells:[{...card,observedAt:now-31*60000}]},
                    {cells:[{...card,temperature:null}]}, {cells:[card],accuracy:4000}]) {
  const fallback = fixture({...bora,...opts});await flush();
  assert.equal(fallback.node('outdoorTempValue').textContent,'4.1°C');
  assert.match(fallback.node('outdoorTempSource').textContent,/^관측소 /);
}
console.log('KMA neighbourhood grid, adjacent cell, signed and zero readings, observation time and labelled station fallback passed');

assert.match(html, /id="weatherProblem"[\s\S]*?href="https:\/\/www.weather.go.kr\/w\/index.do"[\s\S]*?<\/dialog>/);
const ok = data => ({ok:true,json:async()=>data});
const staleData = data => ({...data,fetchedAt:now-14*3600000});
const nearby = data => ({...data,cells:[{...card,temperature:10.1,observedAt:now-10*60000}]});

// Reopen a last-night publication with no usable local cache. Both sources
// are independent: either can supply current KMA data.
for (const usable of [liveUrl,publishedUrl]) {
  const test = fixture({...bora,stale:true,respond(url,data) {
    if (url === usable) return Promise.resolve(ok({...nearby(data),fetchedAt:now}));
    return url === publishedUrl ? Promise.resolve(ok(staleData(data))) : Promise.reject(Error('connection lost'));
  }});
  await flush();
  assert.deepEqual(test.requests,[liveUrl,publishedUrl]);
  assert.equal(test.node('outdoorTempValue').textContent,'10.1°C');
  assert.match(test.node('outdoorTempSource').textContent,/^동네 /);
}
let finishLive;
const early = fixture({...bora,embedded:false,respond(url,data) {
  if (url === publishedUrl) return Promise.resolve(ok(nearby(data)));
  return new Promise(resolve=>{finishLive=()=>resolve(ok({...nearby(data),
    cells:[{...card,temperature:3.2,observedAt:now-20*60000}]}));});
}});
await flush();
assert.equal(early.node('outdoorTempValue').textContent,'10.1°C','Backup paints while the live request is pending');
finishLive();await flush();
assert.equal(early.node('outdoorTempValue').textContent,'10.1°C','A later reply cannot rewind the observation');
assert.equal(early.positions.length,1,'Repainting a refresh does not reacquire GPS');

// If a newer saved snapshot is partial, the newer timestamp alone cannot
// discard an embedded cell. The same rule applies to a partial live refresh.
const partial = fixture({...bora,cells:[card],respond:async(url,data)=>ok({...data,cells:[],fetchedAt:now+1000})});
await flush();
assert.equal(partial.node('outdoorTempValue').textContent,'5.0°C');
assert.equal(JSON.parse(partial.stored()).cells[0].x,62);

// Data past its observation limit must never be displayed, even if just downloaded.
let connected=false;
const expired = fixture({...bora,embedded:false,respond:async(url,data)=>ok(connected ? nearby(data) :
  {...data,cells:[{...card,observedAt:now-3600000}],stations:[]})});
await flush();
assert.equal(expired.node('outdoorTempValue').textContent,'--°C');
assert.equal(expired.node('outdoorTempSource').textContent,'갱신 대기');
expired.node('outdoorTempBtn').events.click({button:0,preventDefault(){}});
assert.ok(expired.node('weatherProblem').open);
connected=true;expired.events.online();await flush();
assert.equal(expired.node('outdoorTempValue').textContent,'10.1°C');
assert.equal(expired.node('weatherProblem').open,false,'Dismiss obsolete failure text after recovery');
assert.equal(expired.node('outdoorTempBtn').dataset.weatherState,'ready');

// Restore an old open tab. Freshness and GPS are evaluated at resume time.
const sleeper = fixture({...bora,cells:[card],respond:async(url,data)=>ok(connected ? {
  ...nearby(data),fetchedAt:now} : staleData(data))});
await flush();
now+=14*3600000;
connected=false;sleeper.events.visibilitychange();await flush();
assert.equal(sleeper.node('outdoorTempValue').textContent,'--°C');
connected=true;sleeper.node('weatherTryAgain').events.click();await flush();
assert.equal(sleeper.node('outdoorTempValue').textContent,'10.1°C');
assert.ok(sleeper.requests.every(url=>url===liveUrl||url===publishedUrl));
console.log('Cold start, independent fallback, out-of-order replies, stale observations, resume and recovery passed');
