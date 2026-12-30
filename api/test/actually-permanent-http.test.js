import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

const root = '/api/healthsync/actually';
const origin = 'https://vant.example.test';
const secret = 'd'.repeat(64), proxy = 'c'.repeat(64);
async function fixture(t, enabled = true, managed = false, sleepEnabled=false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-actually-durable-'));
  fs.writeFileSync(path.join(dir,'secret'),secret);
  const users=['one','two'].map(id=>({id,name:id,...(managed?{email:id+'@example.test',independentAt:'2026-01-01',rights:[{kind:'premium',startsAt:1,endsAt:null}]}:{})}));
  fs.writeFileSync(path.join(dir,'db.json'),JSON.stringify({users}));
  let child, port, storageKey = 'a'.repeat(64), healthEnabled=true;
  const stop = async () => { if (child) { const exit = once(child,'exit'); child.kill(); await exit; child = null; } };
  const start = async () => {
    child = spawn(process.execPath,['server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{
      ...process.env, PORT:'0', DATA_DIR:dir, ORIGIN:origin, RP_ID:new URL(origin).hostname,
      VANT_HEALTHSYNC:healthEnabled?'1':'0', VANT_HEALTHSYNC_KEY:storageKey, VANT_HTTPS_PROXY_TOKEN:proxy,
      VANT_ACTUALLY_HEALTHSYNC:enabled?'1':'0', VANT_ACTUALLY_SLEEP:sleepEnabled?'1':'0', VANT_ADAPTIVE_STATUS_2:'all', VANT_MANAGED_ACCESS:managed?'1':'0', VANT_ACCOUNT_POLICY:managed?'1':'0',
    },stdio:['ignore','pipe','pipe']});
    let log=''; for(const p of [child.stdout,child.stderr])p.on('data',c=>log+=c);
    port=await boundPort(child,()=>log);
  };
  t.after(async()=>{await stop();fs.rmSync(dir,{recursive:true,force:true})});
  await start();
  const signed=uid=>{const v=uid+':'+(Date.now()+600000)+':0:c';return '__Host-gymsid='+v+'.'+createHmac('sha256',secret).update(v).digest('base64url')};
  const call=async(method,pathname,{uid,token,body,https=true,sameOrigin=true}={})=>{
    const r=await fetch('http://127.0.0.1:'+port+pathname,{method,headers:{
      'Content-Type':'application/json',...(https?{'x-forwarded-proto':'https','x-vant-https-proxy':proxy}:{}),
      ...(uid?{cookie:signed(uid),origin:sameOrigin?origin:'https://other.test'}:{}),...(token?{authorization:'Bearer '+token}:{}),
      ...(body?.device_id?{'x-device-id':body.device_id}:{}),
    },body:body===undefined?undefined:JSON.stringify(body)});
    return [r.status,await r.json(),r.headers.get('cache-control')];
  };
  return {dir,call,restart:async(key=storageKey,nextEnabled=enabled,expire,nextHealthEnabled=healthEnabled)=>{await stop();storageKey=key;enabled=nextEnabled;healthEnabled=nextHealthEnabled;if(expire){const file=path.join(dir,'db.json');const data=JSON.parse(fs.readFileSync(file,'utf8'));data.users.find(u=>u.id===expire).rights=[{kind:'premium',startsAt:1,endsAt:2}];fs.writeFileSync(file,JSON.stringify(data));}await start();}};
}

const actualBatch=(workouts=[],extra={})=>({
  schema:'open-health-export/v1',app:{name:'Actually Free Health Data',version:'1.0.0 (1)'},
  exportedAt:new Date().toISOString(),workouts,metrics:[],sleep:[],deleted:[],...extra
});
const workout=(id=randomUUID())=>{
 const end=Date.now()-2000,start=end-60000;
 return {id,type:'Running',start:new Date(start).toISOString(),end:new Date(end).toISOString(),durationMin:1,
  avgHr:100,distanceKm:0.2,source:'Synthetic device'};
};

const healthyBatch=(workouts=[],device=randomUUID(),extra={})=>({
 device_id:device,export_id:randomUUID(),generated_at:new Date().toISOString(),timezone:'UTC',
 source:'ios-healthkit',schema_version:2,date_range:{start:new Date(Date.now()-3600000).toISOString(),end:new Date().toISOString()},
 workouts,metrics:[],deletions:[],...extra
});
const healthyWorkout=w=>({id:'healthkit:'+w.id,activity_type:'running',duration_seconds:60,distance_meters:200,
 start_at:w.start,end_at:w.end,source_name:'Synthetic device',metadata:{average_heart_rate_bpm:111}});

test('permanent Actually route disabled by default; no health sync regression',async t=>{
 const {call}=await fixture(t,false);
 assert.equal((await call('GET','/api/config',{uid:'one'}))[1].actually_healthsync,undefined);
 assert.equal((await call('POST',root+'/connect',{uid:'one',body:{consent:true,zone:'UTC'}}))[0],404);
 assert.equal((await call('POST','/api/healthsync/connect',{uid:'one',body:{consent:true,scopes:['workouts']}}))[0],201);
});

test('permanent Actually credentials, status, scope, restart, idempotence and privacy via real HTTP',async t=>{
 const {call,dir,restart}=await fixture(t);
 const body={consent:true,zone:'UTC'};
 assert.equal((await call('GET','/api/config',{uid:'one'}))[1].actually_healthsync,true);
 assert.equal((await call('GET','/api/config',{uid:'one'}))[1].actually_sleep,undefined);
 assert.equal((await call('GET','/api/config'))[1].actually_healthsync,undefined);
 assert.equal((await call('POST',root+'/connect',{body}))[0],401);
 assert.equal((await call('POST',root+'/connect',{uid:'one',sameOrigin:false,body}))[0],403);
 assert.equal((await call('POST',root+'/connect',{uid:'one',https:false,body}))[0],403);
 assert.equal((await call('POST',root+'/connect',{uid:'one',body:{consent:false,zone:'UTC'}}))[0],400);
 assert.equal((await call('POST',root+'/connect',{uid:'one',body:{consent:true,zone:'invalid'}}))[0],400);
 const [status,credentials,cache]=await call('POST',root+'/connect',{uid:'one',body});
 assert.equal(status,201);assert.equal(cache,'no-store');
 assert.equal(credentials.url,origin+root+'/upload');
 const {token}=credentials;
 assert.match(token,/^one\.vact2_[\w-]{43}$/);
 assert.equal((await call('POST',root+'/sleep-consent',{uid:'one',body:{consent:true}}))[0],403);
 assert.equal((await call('GET',root+'/status',{uid:'two'}))[1].connected,false);
 assert.equal((await call('POST',root+'/credentials',{uid:'two'}))[0],404);
 assert.equal((await call('POST',root+'/credentials',{token}))[0],401);
 assert.equal((await call('GET',root+'/status',{uid:'one'}))[1].token,undefined);
 await restart();
 assert.deepEqual((await call('POST',root+'/credentials',{uid:'one'})).slice(0,2),[200,credentials]);
 const db=new DatabaseSync(path.join(dir,'healthsync.sqlite'));
 const saved=db.prepare('SELECT * FROM actually_connections WHERE owner=?').get('one');
 assert.match(saved.hash,/^[a-f0-9]{64}$/);
 assert.ok(!JSON.stringify(saved).includes(token.split('.')[1])); db.close();
 const upload=(body,credential=token)=>call('POST',root+'/upload',{token:credential,body});
 assert.equal((await upload(actualBatch([],{test:true}),'bad'))[0],401);
 assert.deepEqual((await upload(actualBatch([],{test:true}))).slice(0,2),[200,{ok:true,test:true,received:0,duplicates:0,deleted:0}]);
 let state=(await call('GET',root+'/status',{uid:'one'}))[1];
 assert.ok(state.testVerifiedAt>0);assert.equal(state.verifiedAt,null);
 const w=workout();
 assert.equal((await upload(actualBatch([w],{sleep:[{}]})))[0],422);
 assert.equal((await upload(actualBatch([{...w,route:[]}])))[0],422);
 assert.equal((await upload(actualBatch([w],{metrics:[{}]})))[0],422);
 assert.equal((await upload(actualBatch([w],{test:true})))[0],422);
 const payload=actualBatch([w]);
 const ingested=await upload(payload);
 assert.deepEqual(ingested.slice(0,2),[200,{ok:true,test:false,received:1,duplicates:0,deleted:0}]);
 assert.equal((await upload(payload))[1].duplicates,1);
 assert.equal((await upload(actualBatch([w])))[1].duplicates,1);
 state=(await call('GET',root+'/status',{uid:'one'}))[1];
 assert.ok(state.verifiedAt>0);assert.ok(state.lastSync>0);assert.equal(state.lastData,Date.parse(w.start));
 let workouts=(await call('GET','/api/healthsync/workouts',{uid:'one'}))[1].workouts;
 assert.equal(workouts.length,1);assert.equal(workouts[0].id,'healthkit:'+w.id);assert.equal(workouts[0].integrationProvider,'actually');
 assert.equal(workouts[0].avgHr,100);assert.equal(workouts[0].meters,200);
 assert.equal((await call('GET','/api/healthsync/workouts',{uid:'two'}))[1].workouts.length,0);
 const sharedStatus=(await call('GET','/api/healthsync?status=1',{uid:'one'}))[1];
 assert.equal(sharedStatus.actuallyConnected,true);assert.equal(sharedStatus.actuallyVerifiedAt,state.verifiedAt);
 assert.equal((await call('GET','/api/healthsync?status=1',{uid:'one'}))[1].connected,false);
 const rotated=(await call('POST',root+'/connect',{uid:'one',body}))[1];
 assert.notEqual(rotated.token,token);assert.equal((await upload(payload))[0],401);
 assert.equal((await upload(actualBatch([w]),rotated.token))[1].duplicates,1);
 assert.equal((await call('POST',root+'/disconnect',{uid:'one'}))[0],200);
 assert.equal((await upload(actualBatch([w]),rotated.token))[0],401);
 assert.equal((await call('POST',root+'/credentials',{uid:'one'}))[0],404);
 assert.equal((await call('GET','/api/healthsync/workouts',{uid:'one'}))[1].workouts.length,1);
 assert.equal((await call('DELETE','/api/healthsync',{uid:'one'}))[0],200);
 assert.equal((await call('GET','/api/healthsync/workouts',{uid:'one'}))[1].workouts.length,0);
});

test('Actually and HealthySync share UUID identity but cannot overwrite or delete each other or verify unrelated grants',async t=>{
 const {call}=await fixture(t);const uid='one';
 const a=(await call('POST',root+'/connect',{uid,body:{consent:true,zone:'UTC'}}))[1].token;
 const h=(await call('POST','/api/healthsync/connect',{uid,body:{consent:true,scopes:['workouts','recovery']}}))[1].token;
 const ad=(body)=>call('POST',root+'/upload',{token:a,body});
 const hd=(body)=>call('POST','/api/apple-health/sync',{token:h,body});
 const hDevice=randomUUID(), w=workout(), w2=workout();
 assert.equal((await ad(actualBatch([w])))[1].received,1);
 let status=(await call('GET','/api/healthsync?status=1',{uid}))[1];
 assert.equal(status.verifiedAt,null);assert.equal(status.lastData,null);
 assert.equal((await hd(healthyBatch([healthyWorkout(w)],hDevice)))[1].duplicates,1);
 assert.equal((await hd(healthyBatch([healthyWorkout(w2)],hDevice)))[1].received,1);
 assert.equal((await ad(actualBatch([w2])))[1].duplicates,1);
 let workouts=(await call('GET','/api/healthsync/workouts',{uid}))[1].workouts;
 assert.equal(workouts.length,2);
 assert.equal(workouts.find(x=>x.id.endsWith(w.id)).avgHr,100);
 assert.equal(workouts.find(x=>x.id.endsWith(w2.id)).avgHr,111);
 const aDel=await ad(actualBatch([],{deleted:[{type:'workouts',id:w2.id}]}));
 assert.equal(aDel[1].deleted,0);
 const hDel=await hd(healthyBatch([],hDevice,{deletions:[{kind:'workout',id:'healthkit:'+w.id}]}));
 assert.equal(hDel[1].deleted,0);
 assert.equal((await call('GET','/api/healthsync/workouts',{uid}))[1].workouts.length,2);
 assert.equal((await ad(actualBatch([],{deleted:[{type:'workouts',id:w.id}]})))[1].deleted,1);
 assert.equal((await hd(healthyBatch([healthyWorkout(w)],hDevice)))[1].received,0);
 assert.equal((await call('GET','/api/healthsync/workouts',{uid}))[1].workouts.length,1);
});

test('Actually grants fail closed after a protected storage key rotation or malformed digest, then require renewed consent',async t=>{
 const {call,dir,restart}=await fixture(t);
 const uid='one', body={consent:true,zone:'UTC'}, probe=actualBatch([],{test:true});
 const original=(await call('POST',root+'/connect',{uid,body}))[1].token;
 const other=(await call('POST',root+'/connect',{uid:'two',body}))[1].token;
 const upload=(token)=>call('POST',root+'/upload',{token,body:probe});
 assert.equal((await upload('two.'+original.split('.')[1]))[0],401);
 assert.equal((await upload(original))[0],200);
 await restart();
 assert.equal((await call('POST',root+'/credentials',{uid}))[1].token,original);
 assert.equal((await upload(original))[0],200);
 // Empty probes did not create encrypted workout records; rotation is therefore safe here.
 await restart('b'.repeat(64));
 assert.equal((await call('GET',root+'/status',{uid}))[1].connected,false);
 assert.equal((await call('POST',root+'/credentials',{uid}))[0],404);
 assert.equal((await upload(original))[0],401);
 assert.equal((await upload(other))[0],401);
 assert.equal((await call('GET','/api/healthsync?status=1',{uid}))[1].actuallyConnected,false);
 assert.equal((await call('POST',root+'/connect',{uid,body:{consent:false,zone:'UTC'}}))[0],400);
 assert.equal((await call('POST',root+'/credentials',{uid}))[0],404);
 const renewed=(await call('POST',root+'/connect',{uid,body}))[1].token;
 assert.notEqual(renewed,original);
 assert.equal((await upload(renewed))[0],200);
 assert.equal((await upload(original))[0],401);
 assert.equal((await call('GET',root+'/status',{uid:'two'}))[1].connected,false);
 // Simulate a damaged digest in a synthetic store, not a real account.
 const db=new DatabaseSync(path.join(dir,'healthsync.sqlite'));
 db.prepare('UPDATE actually_connections SET hash=? WHERE owner=?').run('bad-digest',uid);db.close();
 assert.equal((await call('GET',root+'/status',{uid}))[1].connected,false);
 assert.equal((await call('POST',root+'/credentials',{uid}))[0],404);
 assert.equal((await upload(renewed))[0],401);
 const repaired=(await call('POST',root+'/connect',{uid,body}))[1].token;
 assert.equal((await upload(renewed))[0],401);
 assert.equal((await upload(repaired))[0],200);
});

test('owner-only privacy grant survives feature withdrawal and benefit expiry, revokes without deleting history',async t=>{
 const {call,restart}=await fixture(t,true,true), body={consent:true,zone:'UTC'}, w=workout();
 const token={};
 for(const uid of ['one','two']){
  assert.equal((await call('GET','/api/config',{uid}))[1].actually_grant,undefined);
  const granted=await call('POST',root+'/connect',{uid,body});assert.equal(granted[0],201);token[uid]=granted[1].token;
  assert.equal((await call('POST',root+'/upload',{token:token[uid],body:actualBatch([w])}))[0],200);
  assert.equal((await call('GET','/api/config',{uid}))[1].actually_grant,true);
 }
 assert.equal((await call('GET','/api/config'))[1].actually_grant,undefined);
 assert.equal((await call('GET','/api/config',{uid:'one',https:false}))[1].actually_grant,undefined);
 await restart(undefined,false,undefined,false);
 assert.equal((await call('GET','/api/config',{uid:'one'}))[1].healthsync,undefined);
 assert.equal((await call('GET','/api/config',{uid:'one'}))[1].actually_healthsync,undefined);
 assert.equal((await call('GET','/api/config',{uid:'one'}))[1].actually_grant,true);
 const status=(await call('GET',root+'/status?owner=two',{uid:'one'}))[1];
 assert.equal(status.connected,false);assert.equal(status.hasGrant,true);assert.equal(status.token,undefined);
 assert.equal((await call('POST',root+'/credentials',{uid:'one'}))[0],404);
 assert.equal((await call('POST',root+'/disconnect',{uid:'one',sameOrigin:false}))[0],403);
 assert.equal((await call('POST',root+'/disconnect',{token:token.one}))[0],401);
 assert.equal((await call('POST',root+'/disconnect',{uid:'one',body:{owner:'two'}}))[0],200);
 assert.equal((await call('GET',root+'/status',{uid:'one'}))[1].hasGrant,false);
 assert.equal((await call('GET',root+'/status',{uid:'two'}))[1].hasGrant,true);
 assert.equal((await call('GET','/api/config',{uid:'one'}))[1].actually_grant,undefined);
 assert.equal((await call('GET','/api/healthsync/workouts',{uid:'one'}))[1].workouts.length,1);
 await restart(undefined,true,'two',true);
 assert.equal((await call('GET','/api/config',{uid:'two'}))[1].account_benefits.advanced,false);
 assert.equal((await call('GET','/api/config',{uid:'two'}))[1].actually_healthsync,undefined);
 assert.equal((await call('GET','/api/config',{uid:'two'}))[1].actually_grant,true);
 assert.equal((await call('POST',root+'/credentials',{uid:'two'}))[0],403);
 assert.equal((await call('POST',root+'/upload',{token:token.two,body:actualBatch([],{test:true})}))[0],401);
 assert.equal((await call('POST',root+'/upload',{token:token.one,body:actualBatch([],{test:true})}))[0],401);
 assert.equal((await call('POST',root+'/disconnect',{uid:'two'}))[0],200);
 assert.equal((await call('GET',root+'/status',{uid:'two'}))[1].hasGrant,false);
 assert.equal((await call('GET','/api/healthsync/workouts',{uid:'two'}))[1].workouts.length,1);
});

test('Actually sleep is separately consented and cannot verify or replace workouts; revocation excludes readiness and keeps history',async t=>{
 const {call}=await fixture(t,true,false,true), uid='one';
 // Pick a fixed-offset zone currently in its morning, making the adaptive
 // readiness assertion independent of test execution time.
 const now=new Date(), delta=((8-now.getUTCHours()+12+24)%24)-12;
 const zone=delta===0?'UTC':'Etc/GMT'+(delta>0?'-':'+')+Math.abs(delta);
 const timezone=encodeURIComponent(zone);
 const token=(await call('POST',root+'/connect',{uid,body:{consent:true,zone}}))[1].token;
 const upload=body=>call('POST',root+'/upload',{token,body});
 const status=()=>call('GET',root+'/status',{uid});
 const grant=consent=>call('POST',root+'/sleep-consent',{uid,body:{consent}});
 const wake=new Date(now);wake.setUTCMinutes(0,0,0);wake.setUTCHours(wake.getUTCHours()-2);
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(wake), start=new Date(wake.getTime()-7*3600000);
 const sample={id:randomUUID(),start:start.toISOString(),end:wake.toISOString(),stage:'core',source:'Synthetic Sleep'};
 const batch=actualBatch([],{sleep:[sample]});
 assert.equal((await call('GET','/api/config',{uid}))[1].actually_sleep,true);
 assert.equal((await upload(batch))[0],422);
 assert.equal((await grant(true))[0],200);
 assert.equal((await status())[1].sleepConsent,true);
 const current=await call('GET','/api/readiness/history?timezone='+timezone+'&days=1&end='+day,{uid});
 assert.notEqual(current[1].snapshots[0].components?.sleep,87.5);
 assert.equal((await upload(actualBatch([],{sleep:[sample],metrics:[{name:'heart_rate',data:[]}]})))[0],422);
 const accepted=await upload(batch);assert.equal(accepted[0],200);assert.equal(accepted[1].received,1);
 const receipt=(await status())[1];assert.equal(receipt.verifiedAt,null);assert.ok(receipt.sleepVerifiedAt>0);
 assert.equal((await upload(batch))[1].duplicates,1);
 const withSleep=(await call('GET','/api/readiness/history?timezone='+timezone+'&days=1&end='+day,{uid}))[1];
 assert.equal(withSleep.snapshots[0].components.sleep,87.5);
 const adaptive=(await call('GET','/api/readiness?timezone='+timezone,{uid}))[1].morning_v2;
 assert.equal(adaptive.local_date,day);assert.equal(adaptive.sleep.duration_minutes,420);
 assert.equal(adaptive.sleep.source,'wearable');assert.equal(adaptive.sleep.method,'sleep-duration-estimate');
 assert.equal(adaptive.pending_questions.includes('sleep'),false);
 assert.equal((await grant(false))[0],200);
 assert.equal((await upload(batch))[0],422);
 const after=(await call('GET','/api/readiness/history?timezone='+timezone+'&days=1&end='+day,{uid}))[1];
 assert.equal(after.snapshots[0].components.sleep,null);
 const afterAdaptive=(await call('GET','/api/readiness?timezone='+timezone,{uid}))[1].morning_v2;
 assert.equal(afterAdaptive.sleep.value,null);assert.equal(afterAdaptive.pending_questions.includes('sleep'),true);
 const history=(await call('GET','/api/healthsync/samples?type=sleep_analysis',{uid}))[1].samples;
 assert.equal(history.length,1);assert.equal(history[0].integrationProvider,'actually');
 assert.equal((await call('GET','/api/healthsync/samples?type=sleep_analysis',{uid:'two'}))[1].samples.length,0);
 assert.equal((await status())[1].connected,true);
 assert.equal((await upload(actualBatch([workout()])))[1].received,1);
 assert.ok((await status())[1].verifiedAt>0);
 assert.equal((await grant(true))[0],200);
 assert.equal((await call('GET','/api/readiness/history?timezone='+timezone+'&days=1&end='+day,{uid}))[1].snapshots[0].components.sleep,null);
 const again=actualBatch([],{sleep:[sample],exportedAt:new Date(Date.now()+1000).toISOString()});
 assert.equal((await upload(again))[1].duplicates,1);
 assert.equal((await call('GET','/api/readiness/history?timezone='+timezone+'&days=1&end='+day,{uid}))[1].snapshots[0].components.sleep,87.5);
 assert.equal((await call('POST',root+'/disconnect',{uid}))[0],200);
 assert.equal((await upload(again))[0],401);
 assert.equal((await call('GET','/api/readiness/history?timezone='+timezone+'&days=1&end='+day,{uid}))[1].snapshots[0].components.sleep,null);
});

test('sleep permission is disabled by default, owner bound, deduplicated across providers and revocable with feature off',async t=>{
 const {call,restart}=await fixture(t,true,false,true), uid='one';
 const a=(await call('POST',root+'/connect',{uid,body:{consent:true,zone:'UTC'}}))[1].token;
 const h=(await call('POST','/api/healthsync/connect',{uid,body:{consent:true,scopes:['workouts','recovery']}}))[1].token;
 const wake=new Date();wake.setUTCHours(6,0,0,0);if(wake>Date.now())wake.setUTCDate(wake.getUTCDate()-1);
 const s={id:randomUUID(),start:new Date(wake-6*3600000).toISOString(),end:wake.toISOString(),stage:'deep',source:'Synthetic Sleep'};
 const s2={...s,id:randomUUID(),stage:'core'};
 const upload=(token,body)=>call('POST',root+'/upload',{token,body});
 const hc=healthyBatch([],randomUUID(),{metrics:[{id:'healthkit:'+s.id,type:'sleep_analysis',start_at:s.start,end_at:s.end,value:21600,unit:'seconds',metadata:{sleep_stage:'asleep_deep'}}]});
 assert.equal((await call('POST',root+'/sleep-consent',{uid:'two',body:{consent:true}}))[0],403);
 assert.equal((await call('POST',root+'/sleep-consent',{uid,sameOrigin:false,body:{consent:true}}))[0],403);
 assert.equal((await call('POST','/api/apple-health/sync',{token:h,body:hc}))[1].received,1);
 assert.equal((await call('POST',root+'/sleep-consent',{uid,body:{consent:true}}))[0],200);
 assert.equal((await upload(a,actualBatch([],{sleep:[s,s2]})))[1].received,1);
 assert.equal((await call('GET','/api/healthsync/samples?type=sleep_analysis',{uid}))[1].samples.length,2);
 const removeHealthy=actualBatch([],{deleted:[{type:'sleep_analysis',id:s.id}]});
 assert.equal((await upload(a,removeHealthy))[1].deleted,0);
 const hd={...hc,export_id:randomUUID(),metrics:[],deletions:[{id:'healthkit:'+s2.id,kind:'metric'}]};
 assert.equal((await call('POST','/api/apple-health/sync',{token:h,body:hd}))[1].deleted,0);
 assert.equal((await upload(a,actualBatch([],{deleted:[{type:'sleep_analysis',id:s2.id}]})))[1].deleted,1);
 assert.equal((await call('POST',root+'/sleep-consent',{uid,body:{consent:false}}))[0],200);
 assert.equal((await upload(a,actualBatch([],{sleep:[s]})))[0],422);
 const day=wake.toISOString().slice(0,10);
 assert.equal((await call('GET','/api/readiness/history?timezone=UTC&days=1&end='+day,{uid}))[1].snapshots[0].components.sleep,75);
 // Existing workout-only default remains fail-closed even if the client asks for sleep.
 assert.equal((await call('POST',root+'/sleep-consent',{uid,body:{consent:true}}))[0],200);
 await restart(undefined,false,undefined,false);
 assert.equal((await call('POST',root+'/sleep-consent',{uid,body:{consent:true}}))[0],403);
 assert.equal((await call('GET',root+'/status',{uid}))[1].sleepConsent,true);
 assert.equal((await call('POST',root+'/sleep-consent',{uid,body:{consent:false}}))[0],200);
 assert.equal((await call('GET',root+'/status',{uid}))[1].sleepConsent,false);
});
