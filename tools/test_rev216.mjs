import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {boot,key,targetKey,base,html,assetRoot} from './test_rev216_harness.mjs';

const revision=process.argv[3] || '216';
const previousRevision=String(Number(revision)-1);
assert.match(revision,/^\d+$/,'Expected a numeric build revision');
const destination={name:'형님 도착지',latitude:37.247333,longitude:127.078440,radius:10};
const targetStorage=()=>({[targetKey]:JSON.stringify(destination)});
const offset=(metres,origin=destination)=>({latitude:origin.latitude+metres/111194.92664455874,longitude:origin.longitude});
const fix=(app,metres,time,accuracy=5,origin=destination)=>{
  app.at(base+time); const p=offset(metres,origin); app.fix(p.latitude,p.longitude,accuracy,base+time);
};
const submit=app=>app.event('tripTargetForm','submit');
const saveTarget=(app,target)=>{
  app.node('tripTargetName').value=target.name;
  app.node('tripTargetLat').value=String(target.latitude);
  app.node('tripTargetLon').value=String(target.longitude);
  app.node('tripTargetRadius').value=String(target.radius);
  submit(app);
};
const startArmed=(storage=targetStorage(),AudioContext,mobile={})=>{
  const app=boot(storage,base,false,[],AudioContext,[],'',mobile);
  app.click('tripDepart'); fix(app,200,1000,20);
  assert.equal(app.state().leftArea,true,'A confidently distant fix arms even when its error exceeds the 10m arrival gate');
  return app;
};
const tests=[];
const test=(name,run)=>tests.push({name,run});
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('production build embeds one map picker and refreshes all Rev'+revision+' offline entry points',()=>{
  for(const id of ['tripTimer','tripTargetToggle','tripTargetForm','tripTargetMap','tripTargetRadius','tripTargetRecent']) {
    assert.equal((html.match(new RegExp('id="'+id+'"','g')) || []).length,1,'Exactly one integrated '+id);
  }
  assert.match(html,/<option value="10" selected>10m/);
  for(const file of ['index.html','cctv.html','alarm.html','timer-records.html']) {
    const built=readFileSync(assetRoot+'/'+file,'utf8');
    if(file!=='timer-records.html') assert.ok(built.includes('Rev.'+revision),file+' exposes the new revision');
    assert.ok(built.includes('sw.js?v='+revision),file+' registers the new worker revision');
    assert.ok(!built.includes('sw.js?v='+previousRevision),file+' does not retain the old worker registration');
  }
  const worker=readFileSync(assetRoot+'/sw.js','utf8');
  assert.ok(worker.includes('1560-timetable-rev'+revision+'-v1'));
  assert.ok(worker.includes('REVISION="'+revision+'"'));
});

test('map selection: 10m default, explicit save, persistence, zero and invalid coordinates',()=>{
  const data={}; const app=boot(data); app.click('tripTargetToggle');
  assert.equal(app.node('tripTargetRadius').value,'10');
  assert.equal(app.target(),null);
  app.click('tripMapChoose');
  assert.equal(app.target(),null,'Selecting pin alone does not commit settings');
  assert.ok(Math.abs(Number(app.node('tripTargetLat').value)-destination.latitude)<1e-7);
  assert.ok(Number(app.node('tripTargetCircle').style.width.replace('px',''))>50,'10m geographic circle has a computed projected size');
  app.node('tripTargetName').value=destination.name; submit(app);
  assert.deepEqual(app.target(),destination);
  const reloaded=boot(data);reloaded.click('tripTargetToggle');
  assert.equal(reloaded.node('tripTargetRadius').value,'10');
  assert.equal(reloaded.node('tripTargetLat').value,String(destination.latitude));
  for(const [lat,lon] of [['','127'],['91','127'],['37','181'],['NaN','127']]) {
    reloaded.node('tripTargetLat').value=lat;reloaded.node('tripTargetLon').value=lon;submit(reloaded);
    assert.deepEqual(reloaded.target(),destination);
  }
  saveTarget(reloaded,{...destination,name:'영점',latitude:0,longitude:0});
  assert.equal(reloaded.target().latitude,0);assert.equal(reloaded.target().longitude,0);
});

test('recent destinations: eight latest, deduplication, and selection before saving',()=>{
  const app=boot({});app.click('tripTargetToggle');
  for(let i=0;i<10;i++) saveTarget(app,{...destination,name:'도착지 '+i,latitude:37+i/10000});
  let recent=JSON.parse(app.storage[targetKey+'-recent']);
  assert.equal(recent.length,8);assert.equal(recent[0].name,'도착지 9');assert.equal(recent[7].name,'도착지 2');
  saveTarget(app,recent[0]);recent=JSON.parse(app.storage[targetKey+'-recent']);assert.equal(recent.length,8);
  app.node('tripTargetRecent').value='7';app.event('tripTargetRecent','change');
  assert.equal(app.node('tripTargetName').value,'도착지 2');
  assert.equal(app.target().name,'도착지 9');submit(app);assert.equal(app.target().name,'도착지 2');
});

test('current-position picker rejects stale/future/inaccurate fixes and ignores cancelled requests',()=>{
  const app=boot({});app.click('tripTargetToggle');
  for(const [lat,lon,accuracy,timestamp] of [[37,127,11,base],[37,127,5,base-15001],[37,127,5,base+3001],[91,127,5,base],[37,181,5,base]]) {
    app.click('tripTargetHere');app.probes.at(-1).success({coords:{latitude:lat,longitude:lon,accuracy},timestamp});
    assert.equal(app.node('tripTargetLat').value,'');
  }
  app.click('tripTargetHere'); const stale=app.probes.at(-1);
  app.node('tripTargetLat').value='36';app.node('tripTargetLon').value='126';app.event('tripTargetLat','input');
  stale.success({coords:{latitude:37,longitude:127,accuracy:5},timestamp:base});
  assert.equal(app.node('tripTargetLat').value,'36','Late GPS cannot replace typed coordinates');
  app.click('tripTargetHere');const reset=app.probes.at(-1);app.click('tripTargetReset');
  reset.success({coords:{latitude:37,longitude:127,accuracy:5},timestamp:base});
  assert.equal(app.node('tripTargetLat').value,'','Late GPS cannot undo reset');
  app.click('tripTargetHere');app.probes.at(-1).success({coords:{latitude:37,longitude:127,accuracy:5},timestamp:base});
  assert.equal(app.node('tripTargetLat').value,'37');submit(app);assert.equal(app.target().latitude,37);
});

test('map gestures and typed coordinates cancel old location requests and select the pin',()=>{
  const app=boot({});app.click('tripTargetToggle');app.click('tripTargetHere');const probe=app.probes.at(-1);
  app.event('tripTargetMap','pointerdown',{pointerId:1,pointerType:'touch',clientX:210,clientY:190});
  app.event('tripTargetMap','pointermove',{pointerId:1,pointerType:'touch',clientX:240,clientY:190});
  app.event('tripTargetMap','pointerup',{pointerId:1,pointerType:'touch',clientX:240,clientY:190});
  const lon=app.node('tripTargetLon').value;
  assert.ok(Number(lon)<destination.longitude);
  probe.success({coords:{latitude:36,longitude:126,accuracy:5},timestamp:base});
  assert.equal(app.node('tripTargetLon').value,lon);
});

test('destination changes apply to a new trip and preserve the active trip snapshot',()=>{
  const app=startArmed();const original=app.state().customTarget;
  app.click('tripTargetToggle');saveTarget(app,{...destination,name:'다음 도착지',latitude:36});
  assert.deepEqual(app.state().customTarget,original);
  assert.match(app.node('tripTargetSummary').textContent,/이번 운행: 형님 도착지/);
  fix(app,0,10000);fix(app,0,14000);assert.equal(app.state().arrivedAt,base+14000);
  app.at(base+15000);app.click('tripDepart');assert.equal(app.state().customTarget.name,'다음 도착지');
});

test('a reserved departure retains its selected destination through settings changes and reload',()=>{
  const slot=Date.parse('2026-11-11T00:20:00Z');
  const data=targetStorage();let app=boot(data,slot-20000);
  app.reserve('9:20');assert.equal(app.state().scheduled,true);
  assert.deepEqual(app.state().customTarget,destination);
  app.click('tripTargetToggle');saveTarget(app,{...destination,name:'다음 예약 장소',latitude:36});
  assert.deepEqual(app.state().customTarget,destination);
  app=boot(data,slot+1000);assert.equal(app.state().scheduled,undefined);
  assert.deepEqual(app.state().customTarget,destination);
  const far=offset(200);app.fix(far.latitude,far.longitude,5,slot+1000);
  assert.equal(app.state().leftArea,true);
  app.at(slot+10000);app.fix(destination.latitude,destination.longitude,5,slot+10000);
  app.at(slot+14000);app.fix(destination.latitude,destination.longitude,5,slot+14000);
  assert.equal(app.state().arrivedAt,slot+14000);assert.equal(app.elapsed(),'00:00:14');
});

test('no false arrival at origin or 20–30m away; requires departure outside the safety distance',()=>{
  const app=boot(targetStorage());app.click('tripDepart');
  for(const [time,metres] of [[1000,0],[5000,20],[10000,30],[15000,0],[20000,0],[25000,110]]) fix(app,metres,time);
  assert.equal(app.state().arrivedAt,null);assert.equal(app.state().leftArea,undefined);
  fix(app,120,30000);assert.equal(app.state().leftArea,true);
  fix(app,0,40000);assert.equal(app.state().arrivedAt,null);fix(app,0,43000);
  assert.equal(app.state().arrivedAt,base+43000);
});

test('arrival requires two precise in-radius fixes, freezes the counter, persists one receipt and survives stale tabs',()=>{
  const data=targetStorage();const app=startArmed(data);const activeSnapshot=data[key];
  fix(app,15,10000);assert.equal(app.state().arrivedAt,null);
  fix(app,9,20000);assert.equal(app.state().arrivedAt,null);
  fix(app,9,22000);assert.equal(app.state().arrivedAt,null);
  fix(app,9,23000);assert.equal(app.state().arrivedAt,base+23000);
  assert.equal(app.elapsed(),'00:00:23');assert.equal(app.watches.size,0);
  assert.equal(app.state().history.length,1);assert.equal(app.state().arrivalPlace,destination.name);
  app.at(base+900000);assert.equal(app.elapsed(),'00:00:23');
  data[key]=activeSnapshot;app.windowEvents.focus();assert.equal(app.elapsed(),'00:00:23');
  const reloaded=boot(data,base+1000000);assert.equal(reloaded.elapsed(),'00:00:23');
  assert.equal(reloaded.state().history.length,1);
});

test('poor accuracy interrupts candidate continuity and displays a useful GPS status',()=>{
  const app=startArmed();fix(app,0,10000);fix(app,0,14000,11);
  assert.equal(app.state().arrivedAt,null);assert.match(app.node('tripLocationStatus').textContent,/정확도|오차|정확한/);
  fix(app,0,18000);assert.equal(app.state().arrivedAt,null);fix(app,0,22000);
  assert.equal(app.state().arrivedAt,base+22000);
});

test('outside radius, expired candidate, stale/future/duplicate GPS fixes cannot finish',()=>{
  const app=startArmed();fix(app,0,10000);fix(app,15,14000);fix(app,0,18000);
  assert.equal(app.state().arrivedAt,null);
  app.setClock(base+22000);
  app.fix(destination.latitude,destination.longitude,5,base+18000);
  app.fix(destination.latitude,destination.longitude,5,base-10000);
  app.fix(destination.latitude,destination.longitude,5,base+30000);
  assert.equal(app.state().arrivedAt,null);
  fix(app,0,50000);assert.equal(app.state().arrivedAt,null);fix(app,0,54000);assert.equal(app.state().arrivedAt,base+54000);
});

test('permission loss and a hidden-page interruption discard candidate continuity',()=>{
  const app=startArmed();fix(app,0,10000);app.denied();assert.equal(app.watches.size,0);
  app.click('tripGpsRetry');fix(app,0,14000);assert.equal(app.state().arrivedAt,null);
  app.doc.hidden=true;app.documentEvents.visibilitychange();app.doc.hidden=false;app.documentEvents.visibilitychange();
  fix(app,0,18000);assert.equal(app.state().arrivedAt,null);fix(app,0,22000);assert.equal(app.state().arrivedAt,base+22000);
});

test('custom destinations ignore old native GPS endpoints and hash receipts',()=>{
  const native={active:0,start:0,arrival:0,place:''};const calls=[];
  const mobile={prompt(_,raw){const cmd=JSON.parse(raw);calls.push(cmd);if(cmd.action==='state')return JSON.stringify(native);if(cmd.action==='stop')native.active=0;return 'ok';},location:{hash:'',pathname:'/',search:''},history:{replaceState(){mobile.location.hash='';}}};
  const app=startArmed(targetStorage(),undefined,mobile);
  assert.equal(calls.filter(cmd=>cmd.action==='start').length,0);
  assert.equal(app.node('tripBackgroundAlert').hidden,true);assert.equal(app.watches.size,1);
  Object.assign(native,{active:base,start:base,arrival:base+2000,place:'경희대 정문'});app.at(base+5000);app.windowEvents['trip-native-change']();
  assert.equal(app.state().arrivedAt,null);assert.equal(native.active,0);
  mobile.location.hash='#tripArrival='+base+','+(base+2000)+','+encodeURIComponent('경희대 정문')+','+app.state().returnToken;
  app.windowEvents.hashchange();assert.equal(app.state().arrivedAt,null);
  fix(app,0,10000);fix(app,0,14000);assert.equal(app.state().arrivedAt,base+14000);
});

test('auto and manual arrivals schedule exactly three three-note chimes; completion is independent of audio permission',async()=>{
  const notes=[];
  class Audio {
    state='suspended';currentTime=0;destination={};
    async resume(){this.state='running';}
    async decodeAudioData(){return {duration:1.4};}
    createBufferSource(){return {connect(){},start(){}};}
    createOscillator(){let f;return {frequency:{setValueAtTime(v){f=v;}},connect(){},start(at){if(f!==undefined)notes.push({f,at});},stop(){}};}
    createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
  }
  const app=startArmed(targetStorage(),Audio);await settle();assert.equal(notes.length,2);
  fix(app,0,10000);fix(app,0,14000);await settle();assert.equal(notes.length,11);
  assert.deepEqual(notes.slice(2).map(n=>n.f),Array(3).fill([1318.51,1046.5,783.99]).flat());
  app.windowEvents.pageshow();app.click('tripArrive');app.at(base+15000);assert.equal(notes.length,11);
  app.click('tripDepart');await settle();app.at(base+16000);app.click('tripArrive');await settle();assert.equal(notes.length,22);
  const blocked=startArmed();fix(blocked,0,10000);fix(blocked,0,14000);
  assert.equal(blocked.elapsed(),'00:00:14');assert.match(blocked.node('tripSoundStatus').textContent,/대기|지원|불가|소리|음/);
});

test('storage denial, unsupported GPS and corrupt preferences do not prevent manual completion',()=>{
  const denied=boot({},base,true);denied.click('tripTargetToggle');saveTarget(denied,destination);
  assert.match(denied.node('tripTargetNote').textContent,/저장 실패/);
  denied.click('tripDepart');denied.at(base+5000);denied.click('tripArrive');assert.equal(denied.elapsed(),'00:00:05');
  const missing=boot(targetStorage(),base,false,[],undefined,[],'',{}, {noGps:true});
  missing.click('tripDepart');missing.at(base+5000);missing.click('tripArrive');assert.equal(missing.elapsed(),'00:00:05');
  for(const raw of ['{','null',JSON.stringify({...destination,radius:120}),JSON.stringify({...destination,latitude:91})]) {
    const app=boot({[targetKey]:raw});app.click('tripDepart');assert.equal(app.state().customTarget,undefined);
  }
});

test('standalone preview requires an explicit destination before starting and keeps cancellation available',()=>{
  const app=boot({},base,false,[],undefined,[],'',{}, {requireTarget:true});
  assert.equal(app.node('tripTargetSummary').textContent,'저장한 도착지가 없습니다. 지도에서 선택해 주세요.');
  assert.equal(app.node('tripDepart').disabled,true);
  app.click('tripDepart');assert.equal(app.state(),null);assert.equal(app.node('tripTargetForm').hidden,false);
  app.reserve('9:20');assert.equal(app.state(),null);
  saveTarget(app,destination);assert.equal(app.node('tripDepart').disabled,false);
  app.click('tripDepart');assert.deepEqual(app.state().customTarget,destination);
  app.click('tripTargetReset');assert.equal(app.state().customTarget.name,destination.name);
  app.at(base+5000);app.click('tripArrive');assert.equal(app.elapsed(),'00:00:05');
  assert.equal(app.node('tripDepart').disabled,true);
});

let failed=0;
for(const {name,run} of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}
console.log(`${tests.length-failed}/${tests.length} custom regression groups passed`);
if(failed) process.exitCode=1;
