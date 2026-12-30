import test from 'node:test';
import assert from 'node:assert/strict';
import { createActuallyPilot, normalizeActuallyWorkouts } from '../sources/actually-pilot.js';
const origin='https://vant-stg-web-vant-002-staging.up.railway.app';
const id='9F8E7D6C-5B4A-4392-8170-6F5E4D3C2B1A';
const device='11111111-1111-4111-8111-111111111111';
const base=Date.parse('2026-12-29T21:00:00Z');
const iso=ms=>new Date(ms).toISOString();
const payload=(workouts=[],extra={})=>({schema:'open-health-export/v1',exportedAt:iso(base+62000),app:{name:'Actually Free Health Data',version:'1.0.0 (1)'},workouts,metrics:[],sleep:[],deleted:[],...extra});
const workout=(extra={})=>({id,type:'Running',start:iso(base),end:iso(base+60000),durationMin:1,activeKcal:12,distanceKm:.16,avgHr:118,maxHr:144,source:'Garmin Connect',...extra});
test('converts documented payload to canonical HealthKit workout preserving real units, source and ID',()=>{
  const a=normalizeActuallyWorkouts(payload([workout()]),{device,zone:'America/Mexico_City',now:base+65000});
  assert.equal(a.rows.length,1); assert.deepEqual([a.rows[0].id,a.rows[0].sport,a.rows[0].seconds,a.rows[0].meters,a.rows[0].kcal,a.rows[0].avgHr,a.rows[0].maxHr,a.rows[0].sourceName],['healthkit:'+id.toLowerCase(),'run',60,160,12,118,144,'Garmin Connect']);
  const b=normalizeActuallyWorkouts(payload([workout({id:id.toLowerCase()})]),{device,zone:'America/Mexico_City',now:base+65000});
  assert.equal(b.rows[0].id,a.rows[0].id);
  assert.equal(a.exportId,normalizeActuallyWorkouts(payload([workout()]),{device,zone:'America/Mexico_City',now:base+65000}).exportId);
});
test('Rowing and canonical rowing map to row without changing workout scope or unknown activities',()=>{
  const opt={device,zone:'America/Mexico_City',now:base+65000};
  for (const type of ['Rowing','rowing']) {
    const row=normalizeActuallyWorkouts(payload([workout({type})]),opt).rows[0];
    assert.equal(row.activity,'rowing');
    assert.equal(row.sport,'row');
    assert.equal(row.meters,160);
  }
  assert.equal(normalizeActuallyWorkouts(payload([workout({type:'Unknown activity'})]),opt).rows[0].sport,'other');
  assert.equal(normalizeActuallyWorkouts(payload([workout({type:'Rowing'})],{sleep:[{}]}),opt),null);
});
test('rejects wrong schema, routes, unrelated health data, malformed records and oversized batches',()=>{
  const opt={device,zone:'America/Mexico_City',now:base+65000};
  for(const body of [payload([],{schema:'wrong'}),payload([workout({route:[{lat:1,lon:2}]})]),payload([],{metrics:[{name:'heart_rate',data:[]}]}),payload([],{sleep:[{}]}),payload([workout({end:'invalid'})]),payload(Array(501).fill(workout())),payload([workout({id:'invalid'})]),payload([workout()],{test:true}),payload([workout({avgHr:'115'})]),payload([workout({durationMin:0})])]) assert.equal(normalizeActuallyWorkouts(body,opt),null);
  assert.equal(normalizeActuallyWorkouts(payload([],{test:true}),opt).test,true);
  const row=normalizeActuallyWorkouts(payload([workout({type:'Traditional Strength Training',distanceKm:undefined,avgHr:undefined,maxHr:undefined})]),opt).rows[0];
  assert.equal(row.sport,'strength'); assert.equal(row.meters,undefined); assert.equal(row.avgHr,undefined);
});
test('isolated pilot requires owner-bound one-time credential, separate observation, and expires',async()=>{
  let now=base-1000;
  const users={one:{id:'one',version:0},two:{id:'two',version:0}};
  const pilot=createActuallyPilot({enabled:true,origin,now:()=>now,readSession:req=>users[req.uid],findUser:id=>users[id],sessionVersion:u=>u.version,readBody:async req=>req.body,json:(_res,status,body)=>({status,body}),limitAddress:()=> 'local'});
  const call=(method,path,{uid,token,body}={})=>pilot.routes[method+' /api/healthsync/actually-pilot'+path]({uid,body,headers:token?{authorization:'Bearer '+token}:{}},{setHeader(){}});
  assert.equal((await call('POST','/start',{uid:'one',body:{consent:false}})).status,400);
  const issued=await call('POST','/start',{uid:'one',body:{consent:true,zone:'America/Mexico_City'}});
  assert.equal(issued.status,201); assert.equal(issued.body.url,origin+'/api/healthsync/actually-pilot/upload');
  const token=issued.body.token;
  assert.equal((await call('POST','/upload',{body:payload()})).status,401);
  assert.equal((await call('GET','/status',{uid:'two'})).body.active,false);
  now=base+100;
  assert.equal((await call('POST','/observe',{uid:'one'})).status,200);
  now=base+65000;
  assert.equal((await call('POST','/upload',{token,body:payload([],{test:true})})).status,200);
  assert.equal((await call('GET','/status',{uid:'one'})).body.receipt,null);
  assert.equal((await call('POST','/upload',{token,body:payload([workout({start:iso(base-2000),end:iso(base-1000)})])})).status,200);
  assert.equal((await call('GET','/status',{uid:'one'})).body.receipt,null);
  assert.equal((await call('POST','/upload',{token,body:payload([workout()])})).status,200);
  let result=(await call('GET','/status',{uid:'one'})).body.receipt;
  assert.equal(result.endToServerSeconds,5); assert.equal(result.count,1); assert.equal(result.sport,'run');
  now+=10000;
  await call('POST','/upload',{token,body:payload([workout()])});
  assert.equal((await call('GET','/status',{uid:'one'})).body.receipt.count,1);
  assert.equal((await call('GET','/status',{uid:'one'})).body.receipt.endToServerSeconds,5);
  assert.equal((await call('GET','/status',{uid:'two'})).body.receipt,undefined);
  users.one.version=1;
  assert.equal((await call('POST','/upload',{token,body:payload([workout()])})).status,401);
  const next=await call('POST','/start',{uid:'one',body:{consent:true,zone:'America/Mexico_City'}});
  now+=46*60*1000;
  assert.equal((await call('POST','/upload',{token:next.body.token,body:payload([workout()])})).status,401);
});
test('production host never exposes pilot even if enabled',()=>{
  assert.deepEqual(createActuallyPilot({enabled:true,origin:'https://trainvant.com'}).routes,{});
});

test('sleep uses pinned provider stages and wake date only when separately authorized; pilot remains workout-only',()=>{
 const opt={device,zone:'America/Mexico_City',now:base+65000};
 const sleep={id:'84111111-1111-4111-8111-111111111111',start:'2026-12-29T04:00:00Z',end:'2026-12-29T12:00:00Z',stage:'core',source:'Synthetic sleep'};
 const b=payload([],{sleep:[sleep]});
 assert.equal(normalizeActuallyWorkouts(b,opt),null);
 const row=normalizeActuallyWorkouts(b,{...opt,allowSleep:true}).rows[0];
 assert.equal(row.type,'sleep_analysis');assert.equal(row.stage,'asleep_core');assert.equal(row.value,28800);assert.equal(row.d,'2026-12-29');
 for(const stage of ['unknown','bad'])assert.equal(normalizeActuallyWorkouts(payload([],{sleep:[{...sleep,stage}]}),{...opt,allowSleep:true}),null);
 assert.equal(normalizeActuallyWorkouts(payload([],{sleep:[sleep],metrics:[{}]}),{...opt,allowSleep:true}),null);
 assert.equal(normalizeActuallyWorkouts(payload([],{deleted:[{type:'sleep_analysis',id:sleep.id}]}),opt),null);
 assert.equal(normalizeActuallyWorkouts(payload([],{deleted:[{type:'sleep_analysis',id:sleep.id}]}),{...opt,allowSleep:true}).deletions[0].kind,'metric');
});
