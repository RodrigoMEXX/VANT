import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHealthSync } from '../sources/healthsync.js';
import { normalizeBatch } from '../sources/healthsync-model.js';

// Documented v1.0.6 envelope, strictly invented records, no real URL/token/device.
test('documented v2 mixed export: all three activity metrics persist only under explicit consent; recovery and workout scopes remain separate', async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vant-connect-rehearsal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const users = { rehearsalOnly: { id: 'rehearsalOnly' }, otherSynthetic: { id: 'otherSynthetic' } };
  const api = createHealthSync({ dataDir: dir, requested: true, origin: 'https://vant.example.test',
    key: 'a'.repeat(64), json: (_, status, body) => ({status, body}), readSession: req => users[req.uid],
    sessionVersion: () => 0, findUser: id => users[id], limitAddress: () => 'synthetic-fixture',
    readBody: async req => req.body });
  const call = (route, req={}) => api.routes[route](req, {setHeader() {}});
  const root = '/api/healthsync';
  const day = new Date(Date.now()-86400e3).toISOString().slice(0,10);
  const start = day + 'T06:00:00Z', end = day + 'T06:30:00Z';
  const device = randomUUID();
  const source = {source_name:'Invented watch',source_bundle_id:'example.test.synthetic'};
  const metric=(type, unit, value, aggregate=false, metadata={})=>({
    id: aggregate ? 'healthkit:aggregate:'+type+':'+day : 'healthkit:'+randomUUID(),
    start_at:start,end_at:end,type,unit,value,metadata,...source
  });
  const activity=[metric('step_count','count',4312,true),metric('apple_exercise_time','minutes',32,true),metric('active_energy','kcal',285,true)];
  const recovery=[metric('hrv_sdnn','ms',52),metric('resting_heart_rate','count/min',51),metric('sleep_analysis','seconds',1800,false,{sleep_stage:'asleep_core'}),metric('respiratory_rate','count/min',14)];
  // Excluded metadata/type: never collected from a real account.
  const unsupported=metric('blood_glucose','mg/dL',80);
  const workout={id:'healthkit:'+randomUUID(),activity_type:'running',start_at:start,end_at:end,duration_seconds:1800,distance_meters:4800,active_energy_kcal:250,metadata:{average_heart_rate_bpm:'145',max_heart_rate_bpm:'171'},...source};
  const makeBatch = () => ({device_id:device,export_id:randomUUID(),generated_at:new Date().toISOString(),timezone:'UTC',
    source:'ios-healthkit',schema_version:2,date_range:{start:day+'T00:00:00Z',end:day+'T23:59:59Z'},metrics:[...activity,...recovery,unsupported],workouts:[workout],deletions:[]});
  const connect=async scopes=>(await call('POST '+root+'/connect',{uid:'rehearsalOnly',body:{consent:true,scopes}})).body.token;
  const upload=(token,body)=>call('POST /api/apple-health/sync',{headers:{authorization:'Bearer '+token,'x-device-id':device,'x-app-version':'1.0.6'},body});
  const status=async()=> (await call('GET '+root,{uid:'rehearsalOnly',url:root+'?status=1'})).body;
  const samples=async(type,uid='rehearsalOnly')=>(await call('GET '+root+'/samples',{uid,url:root+'/samples?type='+type})).body.samples;
  const receipt=async batch=>(await call('GET '+root+'/batches',{uid:'rehearsalOnly',url:root+'/batches?exportId='+batch.export_id})).body.batches[0].reconciliation;
  const wait=()=>new Promise(r=>setTimeout(r,8));
  let token=await connect(['recovery']);await wait();
  const wrong=makeBatch();
  wrong.metrics=[...activity,unsupported]; // observed class of failure, without actual data
  assert.deepEqual(await upload(token,wrong),{status:200,body:{ok:true,received:0,duplicates:0,deleted:0}});
  assert.equal((await status()).verifiedAt,null);
  assert.deepEqual((await status()).latestRejectedBatch,{submitted:5,discarded:5,reasons:{scope_disabled:4,unsupported_metric:1}});
  assert.deepEqual(await samples('step_count'),[]);

  const previous=token;
  // This is an independently consented *local* synthetic account, not a proposed live scope change.
  token=await connect(['recovery','workouts','activity']);await wait();
  assert.equal((await upload(previous,makeBatch())).status,401);
  const batch=makeBatch();
  const normalized=normalizeBatch(batch,['recovery','workouts','activity']);
  assert.equal(normalized.rows.length,8);
  assert.deepEqual(await upload(token,batch),{status:200,body:{ok:true,received:8,duplicates:0,deleted:0}});
  assert.ok(Number.isSafeInteger((await status()).verifiedAt));
  const rec=await receipt(batch);
  assert.equal(rec.metrics.accepted,7);
  assert.equal(rec.workouts.accepted,1);
  assert.deepEqual(rec.metrics.reasons,{unsupported_metric:1});
  assert.deepEqual(await upload(token,batch),{status:200,body:{ok:true,received:0,duplicates:8,deleted:0}});
  assert.deepEqual(await receipt(batch),rec,'same receipt survives retry');
  const freshBatch={...batch,export_id:randomUUID()};
  assert.deepEqual(await upload(token,freshBatch),{status:200,body:{ok:true,received:0,duplicates:8,deleted:0}});
  for (const row of [...activity,...recovery]){
    const [sample,...extra]=await samples(row.type);
    assert.equal(extra.length,0);
    assert.equal(sample.value,row.value);assert.equal(sample.unit,row.unit);
    assert.equal(sample.integrationProvider,'healthysync');
    if(activity.includes(row)) assert.equal(sample.aggregation,'day');
    assert.deepEqual(await samples(row.type,'otherSynthetic'),[]);
  }
  const {body: workouts}=await call('GET '+root+'/workouts',{uid:'rehearsalOnly',url:root+'/workouts'});
  assert.equal(workouts.workouts.length,1);
  assert.equal(workouts.workouts[0].meters,4800);
  assert.equal(workouts.workouts[0].avgHr,145);
  assert.equal((await call('POST '+root+'/disconnect',{uid:'rehearsalOnly'})).status,200);
  assert.equal((await upload(token,makeBatch())).status,401);
  assert.equal((await status()).connected,false);
});
