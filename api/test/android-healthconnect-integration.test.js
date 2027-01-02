import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHealthSync } from '../sources/healthsync.js';
test('Android grant feeds existing workout history, recovery and readiness without leaking across users',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vant-android-health-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const a={id:'qa-a'},b={id:'qa-b'};
  const source=createHealthSync({dataDir:dir,key:'a'.repeat(64),origin:'https://vant.example.test',requested:true,androidRequested:true,
    json:(res,code,body)=>Object.assign(res,{code,body}),readBody:async req=>req.body,readSession:req=>req.user,sessionVersion:()=>0,
    findUser:id=>[a,b].find(u=>u.id===id),limitAddress:()=>1,readState:()=>({workouts:[]})});
  const call=async(method,p,body,user=a)=>{const res={setHeader(){}};await source.routes[method+' '+p.split('?')[0]]({url:p,body,user,headers:{}},res);return res};
  const root='/api/healthsync',android=root+'/android';
  assert.equal((await call('POST',android+'/connect',{})).code,400);
  const grant=await call('POST',android+'/connect',{consent:true,source:'garmin',scopes:['sleep','exercise'],history:true,metrics:true,zone:'UTC'});
  assert.equal(grant.code,201);assert.ok(grant.body.grant);
  const now=Date.now(), day=new Date(now-86400e3).toISOString().slice(0,10), end=Date.parse(day+'T08:00:00Z'),start=end-7*3600e3,origin='com.garmin.android.apps.connectmobile';
  const body={grant:grant.body.grant,workouts:[{id:'r1',origin,start:end,end:end+60e3,sport:'run',meters:100}],sleep:[{id:'s1',origin,start,end,stages:[{start,end,stage:'asleep_core'}]}]};
  assert.equal((await call('POST',android+'/upload',body,b)).code,403);
  assert.equal((await call('POST',android+'/upload',body)).body.received,2);
  assert.equal((await call('POST',android+'/upload',body)).body.duplicates,2);
  const h=await call('GET',root+'/workouts');assert.equal(h.body.workouts.length,1);assert.equal(h.body.workouts[0].platform,'health_connect');assert.equal(h.body.workouts[0].integrationProvider,'android_healthconnect');
  assert.equal((await call('GET',root+'/workouts',undefined,b)).body.workouts.length,0);
  const summary=await call('GET',root+'?days=30');assert.equal(summary.body.androidConnected,true);assert.equal(summary.body.daily[0].sleep,7*3600);
  const candidates=source.readinessSamples(a.id,{zone:'UTC',now:Date.now(),from:day,through:day});assert.equal(candidates[0].provider,'Health Connect');assert.equal(candidates[0].durationMinutes,420);
  assert.equal((await call('POST',android+'/disconnect',{})).code,200);
  assert.equal((await call('POST',android+'/upload',body)).code,403);
  assert.equal(source.readinessSamples(a.id,{zone:'UTC',now:Date.now(),from:day,through:day}).length,0);
  assert.equal((await call('GET',root+'/workouts')).body.workouts.length,1);
});
