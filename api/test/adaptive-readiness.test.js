import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {atomicWrite} from '../durable.js';
import {fuseAdaptiveReadiness,fuseReadiness} from '../readiness/fusion.js';
import {readinessStore,coachReadiness,exportAdaptiveReadiness,eraseAdaptivePhysiology,exportMorningInputs,exportReadiness} from '../readiness/store.js';
import {readinessRoutes} from '../readiness/routes.js';
import {shiftDate} from '../readiness/calendar.js';

const zone='UTC', date='2026-12-17', id='athlete-a';
const at=(d,h='08:00')=>Date.parse(d+'T'+h+':00Z');
const workout={id:'yesterday',d:shiftDate(date,-1),end:at(shiftDate(date,-1),'19:00'),start:at(shiftDate(date,-1),'18:00'),sessionRpe:6};
test('adaptive fusion uses only valid data, never promotes sleep alone or double-adjusts subjective input',()=>{
  const p={predictive:60,trainingConfidence:'medium'};
  const s={sleep:{score:80},sleepSource:'manual'};
  assert.equal(fuseAdaptiveReadiness({...s}).score,null);
  assert.equal(fuseAdaptiveReadiness({recovery:'nothing'}).score,0);
  assert.equal(fuseAdaptiveReadiness({recovery:'well'}).mode,'subjective');
  assert.equal(fuseAdaptiveReadiness({...p,...s,recovery:'well',feedback:'better'}).score,69);
  assert.equal(fuseAdaptiveReadiness({...p,...s}).score,67);
  assert.equal(fuseAdaptiveReadiness({...p}).score,60);
  assert.equal(fuseAdaptiveReadiness({predictive:60,trainingConfidence:'none'}).score,null);
  const device={...p,sleep:{score:80},sleepSource:'wearable',hrv:{score:70,mature:true}};
  assert.equal(fuseAdaptiveReadiness({...device,recovery:'nothing'}).score,fuseReadiness(device).score);
  assert.equal(fuseAdaptiveReadiness({...device,feedback:'better',recovery:'nothing'}).score,fuseReadiness({...device,feedback:'better'}).score);
  const all={...device,rhr:{score:80,mature:true},sleep:{score:75,directHigh:true}};
  assert.equal(fuseAdaptiveReadiness(all).score,fuseReadiness(all).score);
  assert.equal(fuseAdaptiveReadiness({hrv:{score:80,mature:true},recovery:'moderate'}).score,50);
  assert.equal(fuseAdaptiveReadiness({hrv:{score:80,mature:true}}).score,null);
});
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vant-adaptive-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let enabled=true, samples=[], consent='grant-a', now=at(date), state={workouts:[workout]};
  const store=readinessStore({dir,write:atomicWrite,adaptiveEnabled:uid=>enabled&&uid===id,readPhysiology:()=>samples,readPhysiologyConsent:()=>consent});
  const open=(uid=id)=>store.open(uid,state,zone,now);
  const routes=readinessRoutes({json:(_,status,body)=>({status,body}),readBody:async req=>req.body,readSession:req=>req.id?{id:req.id}:null,readState:()=>state,store,now:()=>now});
  const call=(method,path,body,uid=id)=>routes[method+' /api/readiness'+path]({id:uid,url:'/api/readiness'+path+'?timezone=UTC',body},{});
  return {dir,open,call,disable:()=>enabled=false,advance:(d,h)=>now=at(d,h),setSamples:s=>samples=s,setState:s=>state=s,setConsent:s=>consent=s};
}
test('shared daily claim, partial answers, restart, wearable transition and frozen history',async t=>{
  const {dir,open,call,advance,setSamples,disable,setState,setConsent}=setup(t);
  const start=open().today();
  assert.deepEqual(start.morning_v2.pending_questions,['sleep','recovery']);
  setState({workouts:[workout],active:{id:'in-progress'}});
  assert.equal((await call('POST','/morning/claim',{date})).body.claimed,false);
  setState({workouts:[workout]});
  const claims=await Promise.all(Array.from({length:8},()=>call('POST','/morning/claim',{date})));
  assert.equal(claims.filter(r=>r.body.claimed).length,1);
  assert.equal((await call('POST','/claim',{date})).body.claimed,false);
  const saved=await call('PUT','/morning',{date,revision:0,sleep_minutes:360});
  assert.equal(saved.status,200);
  assert.deepEqual(saved.body.morning_v2.pending_questions,['recovery']);
  assert.equal((await call('PUT','/morning',{date,revision:0,recovery:'well'})).status,409);
  assert.equal((await call('PUT','/morning',{date,revision:1,recovery:'well'})).status,200);
  const manual=open().today().morning_v2;
  assert.equal(manual.recovery,'well');
  assert.deepEqual(manual.pending_questions,[]);
  assert.equal((await call('PUT','/morning',{date,revision:1,recovery:'well'})).status,200);
  setSamples([{athleteId:id,provider:'Apple Health',valid:true,id:'sleep',metric:'sleep',kind:'sleep-duration-estimate',protocol:'main-sleep',source:'estimated',coverage:'medium',value:90,durationMinutes:432,endAt:at(date,'07:00')}]);
  const wearable=open().today().morning_v2;
  assert.equal(wearable.readiness.mode,'wearable');
  assert.equal(wearable.sleep_minutes,360); // retained manual fallback, not the effective sleep source
  assert.equal(wearable.sleep.source,'wearable');
  assert.equal(wearable.sleep.duration_minutes,432);
  assert.equal(wearable.readiness.components.hrv,null);
  assert.equal(wearable.readiness.components.rhr,null);
  assert.equal(wearable.recovery,'well');
  assert.deepEqual(wearable.pending_questions,[]);
  assert.equal(wearable.readiness.components.recovery,null);
  assert.equal((await call('PUT','/morning',{date,revision:2,relative_feedback:'better',assessment_revision:wearable.readiness.revision})).status,200);
  const adjusted=open().today().morning_v2;
  assert.equal(adjusted.readiness.score,Math.min(100,wearable.readiness.score+10));
  assert.equal(coachReadiness(dir,id,date)[0].score,start.current.predicted_readiness);
  assert.equal(open('other').today().morning_v2,undefined);
  advance(shiftDate(date,1),'08:00');
  setSamples([]);
  const next=open().today().morning_v2;
  assert.equal(next.recovery,null);
  assert.equal(open().history(date,1).adaptive_snapshots[0].score,adjusted.readiness.score);
  assert.equal(exportAdaptiveReadiness(dir,id,'grant-a').length,2);
  assert.equal((await call('PUT','/morning',{date,revision:3,recovery:'well'})).status,409);
  setConsent(null);
  assert.equal(open().history(date,1).adaptive_snapshots.length,0);
  setConsent('grant-b');
  assert.equal(open().history(date,1).adaptive_snapshots.length,0);
  eraseAdaptivePhysiology(dir,id,atomicWrite);
  assert.equal(exportAdaptiveReadiness(dir,id,'grant-a').length,1);
  assert.equal(exportMorningInputs(dir,id)[0].recovery,'well');
  // Deletion removes old scores but retains only a revision marker.
  const doc=JSON.parse(fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0]),'utf8'));
  assert.deepEqual(doc.adaptive_days[date],{local_date:date,revision:adjusted.readiness.revision,erased:true});
  disable();
  assert.equal(open().today().morning_v2,undefined);
  assert.equal(open().history(date,1).adaptive_snapshots,undefined);
});
test('only perception available, no fake physiological reading, revocation recomputes current only',async t=>{
  const {open,call,setState}=setup(t);
  setState({});
  const save=await call('PUT','/morning',{date,revision:0,recovery:'nothing'});
  assert.equal(save.status,200);
  assert.equal(save.body.morning_v2.readiness.score,0);
  assert.equal(save.body.morning_v2.readiness.mode,'subjective');
  assert.equal(save.body.morning_v2.readiness.confidence,'low');
  assert.equal((await call('PUT','/morning',{date,revision:1,relative_feedback:'better',assessment_revision:1})).status,409);
  assert.equal((await call('PUT','/morning',{date,revision:1,recovery:'invalid'})).status,400);
  assert.equal((await call('PUT','/morning',{date,revision:1,recovery:'well',relative_feedback:'same',assessment_revision:1})).status,400);
});

test('same-file synthetic restore preserves inputs, revisions and v1 rollback writes',t=>{
  const {dir,open,disable}=setup(t);
  assert.equal(open().saveMorning({date,revision:0,sleep_minutes:480}).status,200);
  assert.equal(open().saveMorning({date,revision:1,recovery:'well'}).status,200);
  const original=open().today().morning_v2;
  const restored=fs.mkdtempSync(path.join(os.tmpdir(),'vant-adaptive-restore-'));
  t.after(()=>fs.rmSync(restored,{recursive:true,force:true}));
  for(const file of fs.readdirSync(dir))fs.copyFileSync(path.join(dir,file),path.join(restored,file));
  const cold=flag=>readinessStore({dir:restored,write:atomicWrite,adaptiveEnabled:()=>flag}).open(id,{workouts:[workout]},zone,at(date));
  // Flag-off reading and a legacy write must not discard v2 fields.
  assert.equal(cold(false).today().morning_v2,undefined);
  cold(false).claim(date);
  const after=cold(true).today().morning_v2;
  assert.equal(after.sleep_minutes,original.sleep_minutes);
  assert.equal(after.recovery,original.recovery);
  assert.equal(after.input_revision,original.input_revision);
  assert.equal(after.readiness.score,original.readiness.score);
  disable();
  assert.equal(open().today().morning_v2,undefined);
});

test('HealthSync deletion scrubs legacy export and even an unavailable adaptive HRV flag without another read',t=>{
  const {dir,open,setSamples,setState,setConsent}=setup(t);
  setState({});
  const samples=Array.from({length:8},(_,i)=>({athleteId:id,id:'hrv-'+i,metric:'hrv',provider:'Apple Health',
    valid:true,protocol:'waking',series:'watch',method:'rmssd',unit:'ms',measuredAt:at(shiftDate(date,-i),'07:00'),value:i===0?20:60}));
  setSamples(samples);
  assert.ok(open().today().morning_v2.readiness.flags.includes('hrv_low'));
  assert.equal(open().today().morning_v2.readiness.mode,'unavailable');
  setConsent(null);setSamples([]);
  eraseAdaptivePhysiology(dir,id,atomicWrite);
  assert.equal(exportAdaptiveReadiness(dir,id).length,0);
  setConsent('grant-b');
  setSamples([...samples,{athleteId:id,provider:'Apple Health',valid:true,id:'sleep',metric:'sleep',
    kind:'sleep-duration-estimate',protocol:'main-sleep',source:'estimated',coverage:'medium',value:80,durationMinutes:384,endAt:at(date,'07:00')}]);
  assert.equal(open().today().current.components.sleep,80);
  setConsent(null);setSamples([]);
  eraseAdaptivePhysiology(dir,id,atomicWrite);
  const legacy=exportReadiness(dir,id)[0];
  assert.equal(legacy.components.sleep,null);
  assert.equal(legacy.components.hrv,null);
  assert.equal(legacy.final_readiness,null);
  assert.deepEqual(legacy.sources,{});
  assert.ok(!legacy.flags.includes('hrv_low'));
  assert.equal(legacy.feedback_seen_base,null);
  assert.equal(exportAdaptiveReadiness(dir,id).length,0);
});

test('adaptive first eligible opening after noon is claimable once, not before the 06:00 cutoff',async t=>{
  const {open,call,advance,setState}=setup(t);
  advance(date,'05:59');
  assert.equal(open().today().morning_v2,null);
  assert.equal((await call('POST','/morning/claim',{date})).body.claimed,false);
  advance(date,'16:00');
  assert.equal(open().today().can_claim,false); // legacy window unchanged
  assert.equal(open().today().morning_v2.can_claim,true);
  setState({active:{id:'in-progress'}});
  assert.equal((await call('POST','/morning/claim',{date})).body.claimed,false);
  setState({});
  const claims=await Promise.all(Array.from({length:5},()=>call('POST','/morning/claim',{date})));
  assert.equal(claims.filter(r=>r.body.claimed).length,1);
  assert.equal((await call('POST','/morning/claim',{date})).body.claimed,false);
  const tomorrow=shiftDate(date,1);
  advance(tomorrow,'21:00');
  assert.equal((await call('POST','/morning/claim',{date})).body.claimed,false);
  assert.equal((await call('POST','/morning/claim',{date:tomorrow})).body.claimed,true);
});

test('valid estimated sleep without training or HRV/RHR asks absolute recovery, never repeats sleep or invents score',async t=>{
 const {open,setState,setSamples,call}=setup(t);
 setState({});
 setSamples([{athleteId:id,provider:'Apple Health',valid:true,id:'sleep-only',metric:'sleep',kind:'sleep-duration-estimate',protocol:'main-sleep',source:'estimated',coverage:'medium',value:87.5,durationMinutes:420,endAt:at(date,'06:00')}]);
 const morning=open().today().morning_v2;
 assert.equal(morning.sleep.source,'wearable');assert.equal(morning.sleep.duration_minutes,420);
 assert.equal(morning.readiness.score,null);assert.equal(morning.readiness.mode,'unavailable');
 assert.deepEqual(morning.pending_questions,['recovery']);
 assert.equal((await call('PUT','/morning',{date,revision:0,relative_feedback:'same',assessment_revision:morning.readiness.revision})).status,409);
 const saved=await call('PUT','/morning',{date,revision:0,recovery:'well'});
 assert.equal(saved.status,200);assert.equal(saved.body.morning_v2.readiness.mode,'adaptive');
 assert.deepEqual(saved.body.morning_v2.pending_questions,[]);
});
