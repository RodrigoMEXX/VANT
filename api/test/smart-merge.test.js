import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { createHealthSync } from '../sources/healthsync.js';
import { smartCandidates, smartAssignments, sameRecording } from '../sources/smart-merge.js';

const M = 60000;
const iso = ts => new Date(ts).toISOString();
const date = iso(Date.now() - 2 * 86400e3).slice(0, 10);
const at = Date.parse(date + 'T13:08:00Z');
const previous = iso(at - 86400e3).slice(0, 10);
function fixture(options = [{}]) {
  const items = {}, snapshots = {};
  options.forEach((updates, i) => {
    const id = 'oc_' + String(i).repeat(32), revision = 'or_' + String(i).repeat(32), key = 'snapshot' + i;
    const { item, routine, from } = updates;
    items[id] = { id, date, zone: 'America/Mexico_City', ...item,
      revisions: [{ id: revision, from: from ?? at - 86400e3, date: item?.date || date, snapshot: key }] };
    snapshots[key] = { routine: { name: 'Sesión ' + i, localTime: '07:00', slot: 'AM',
      ex: [{ prescriptionKind: 'running' }], totalSeconds: 2880, totalMeters: 8240, ...routine } };
  });
  return { trainingOccurrences: { version: 1, items, snapshots }, workouts: [] };
}
const run = { start: at, end: at + 48 * M, seconds: 2880, meters: 8240, sport: 'run', sourceBundle: 'com.example.watch' };
const assign = (S, rows) => smartAssignments(new Map(rows.map((row,i) => [i,smartCandidates(S, row, Math.max(at + 5e6, row.end + M))])));

test('running with schedule or eligible untimed totals links, while unknown totals and ambiguous schedules require review', () => {
  assert.equal(assign(fixture(), [run]).length, 1);
  assert.equal(assign(fixture([{routine:{localTime: undefined}}]), [run]).length, 1);
  const noSignals = fixture([{routine:{localTime:undefined,slot:undefined,totalSeconds:undefined,totalMeters:undefined}}]);
  assert.equal(assign(noSignals,[run]).length,0);
  assert.equal(smartCandidates(noSignals,run,at+5e6).length,1);
  assert.equal(assign(fixture([{},{}]), [run]).length,0);
  assert.equal(assign(fixture(), [run,{...run,start:at+M}]).length,0);
});

test('uses local date and historical revision, preserves adjacent suggestions, and never trusts VANT echoes', () => {
  for (const options of [[{from:at+M}],[{item:{retired:true}}],[{item:{decision:{state:'excused'}}}]]) {
    assert.deepEqual(assign(fixture(options),[run]),[]);
  }
  assert.equal(assign(fixture(),[{...run,sourceBundle:'ch.duartesantos.opengym'}]).length,0);
  assert.equal(smartCandidates(fixture([{item:{date:previous}}]),run,at+5e6).length,1);
  assert.equal(assign(fixture([{item:{date:previous}}]),[run]).length,0);
});

test('AM running and PM strength use discipline and the verified native interval without inventing execution', () => {
  const S = fixture([{}, { item:{workoutId:'native'}, routine:{ex:[{mode:'reps'}],localTime:'17:00',slot:'PM'} }]);
  S.workouts.push({id:'native', start:at+10*60*M, end:at+11*60*M,
    occurrence:{id:'oc_'+'1'.repeat(32),revision:'or_'+'1'.repeat(32)}});
  const strength = {...run,start:at+(10*60+10)*M,end:at+(11*60+4)*M,sport:'strength',meters:undefined};
  assert.equal(assign(S,[strength,run]).length,2);
  assert.equal(smartCandidates(S,strength,strength.end+M)[0].workoutId,'native');
  assert.ok(!sameRecording(strength,{...strength,start:strength.start+30000,end:strength.end+30000}));
  assert.ok(sameRecording(run,{...run,sourceBundle:'com.example.other',start:at+5000,end:run.end+5000}));
});

test('flag, consent, persisted rejection, correction, exclusivity and owner isolation', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'vant-smart-'));
  t.after(() => rmSync(dataDir,{recursive:true,force:true}));
  const state = fixture();
  const user = {id:'athlete'}, other = {id:'other'};
  const options = { dataDir, key:'a'.repeat(64), origin:'https://vant.test', requested:true,
    json:(_,status,body)=>({status,body}), readBody:async req=>req.body, readSession:req=>req.user,
    sessionVersion:()=>1, findUser:id=>[user,other].find(row=>row.id===id), limitAddress:()=> 'local',
    readState:owner=>owner===user.id ? state : null };
  const off=createHealthSync(options);
  const on=createHealthSync({...options,smartMergeRequested:true,androidRequested:true});
  const res={setHeader(){}}, path='/api/healthsync/smart-merge';
  const range='?from=' + date + '&through=' + date;
  const call=(service,method,endpoint,props={})=>service.routes[method+' '+endpoint]({user,url:endpoint+range,...props},res);
  assert.equal((await call(off,'GET',path)).status,404);
  const connection=await call(on,'POST','/api/healthsync/connect',{body:{consent:true,scopes:['workouts']}});
  const device=randomUUID(), id='healthkit:'+randomUUID();
  const body={source:'ios-healthkit',schema_version:2,export_id:randomUUID(),device_id:device,generated_at:iso(run.end),
    timezone:'America/Mexico_City',date_range:{start:iso(run.start),end:iso(run.end)},workouts:[{
      id,activity_type:'running',source_bundle_id:run.sourceBundle,start_at:iso(run.start),end_at:iso(run.end),
      distance_meters:run.meters,duration_seconds:run.seconds}]};
  const send=upload=>call(on,'POST','/api/apple-health/sync',{body:upload,
    headers:{authorization:'Bearer '+connection.body.token,'x-device-id':device}});
  assert.equal((await send(body)).body.received,1);
  const lookup=async()=>(await call(on,'GET',path)).body.workouts[0].smartMerge;
  const link=await lookup();
  assert.equal(link.status,'linked');
  const decision={id,occurrenceId:link.occurrenceId,revisionId:link.revisionId};
  assert.equal((await call(on,'POST',path,{user:other,body:{...decision,action:'unlink'}})).status,403);
  assert.equal((await call(on,'POST',path,{body:{...decision,action:'unlink'}})).status,200);
  assert.equal((await call(on,'POST',path,{body:{...decision,action:'reject'}})).status,200);
  assert.equal((await send({...body,export_id:randomUUID()})).body.duplicates,1);
  assert.equal((await lookup()).status,'independent');
  assert.equal((await call(on,'POST',path,{body:{...decision,action:'confirm'}})).status,200);
  assert.equal((await lookup()).method,'manual');
  const restoreDir = mkdtempSync(join(tmpdir(), 'vant-smart-restore-'));
  t.after(() => rmSync(restoreDir,{recursive:true,force:true}));
  const database = new DatabaseSync(join(dataDir, 'healthsync.sqlite'), { readOnly:true });
  await backup(database, join(restoreDir, 'healthsync.sqlite'));
  database.close();
  const restored = createHealthSync({...options,dataDir:restoreDir,smartMergeRequested:true});
  assert.equal((await call(restored,'GET',path)).body.workouts[0].smartMerge.method,'manual');
  const rolledBack = createHealthSync({...options,dataDir:restoreDir});
  assert.equal((await call(rolledBack,'GET',path)).status,404);
  assert.equal((await call(rolledBack,'GET','/api/healthsync/workouts')).body.workouts[0].id,id);
  // A distinct recording is retained, and a competing confirmation cannot take the same occurrence.
  const secondId = 'healthkit:' + randomUUID();
  const second = {...body.workouts[0], id:secondId, start_at:iso(run.start + 10*M),
    end_at:iso(run.end + 10*M), source_bundle_id:'com.example.second'};
  await send({...body, export_id:randomUUID(), generated_at:second.end_at,
    date_range:{start:second.start_at,end:second.end_at}, workouts:[second]});
  assert.equal((await call(on,'GET',path)).body.workouts.length,2);
  assert.equal((await call(on,'POST',path,{body:{...decision,id:secondId,action:'confirm'}})).status,409);
  assert.deepEqual(state.workouts,[]);

  const androidDevice = randomUUID(), androidId = 'healthconnect:' + randomUUID();
  const android = await call(on,'POST','/api/health-connect/connect',{
    body:{consent:true,scopes:['workouts','advanced'],deviceId:androidDevice},
  });
  assert.equal(android.status,201);
  const androidBody = {
    ...body, source:'android-health-connect',schema_version:1,export_id:randomUUID(),device_id:androidDevice,
    workouts:[{id:androidId,exercise_type:56,sport:'run',data_origin:'com.example.android',
      start_at:iso(run.start),end_at:iso(run.end),modified_at:iso(run.end),distance_meters:run.meters,
      laps:[{start_at:iso(run.start),end_at:iso(run.end)}]}],
  };
  const sendAndroid = batch => call(on,'POST','/api/health-connect/sync',{
    body:batch,headers:{authorization:'Bearer '+android.body.token,'x-device-id':androidDevice},
  });
  assert.equal((await sendAndroid(androidBody)).body.received,1);
  const merged = (await call(on,'GET',path)).body.workouts;
  assert.equal(merged.length,2);
  assert.equal(merged.find(row => row.id === id).canonicalCopies.length,1);
  assert.equal((await call(on,'POST','/api/healthsync/disconnect')).status,200);
  const revoked = new DatabaseSync(join(dataDir, 'healthsync.sqlite'), { readOnly:true });
  assert.equal(revoked.prepare('SELECT count(*) AS n FROM occurrence_activity_links').get().n,0);
  revoked.close();
  const remaining = (await call(on,'GET',path)).body.workouts;
  assert.equal(remaining.length,1);
  assert.equal(remaining[0].provider,'health-connect');
  assert.equal(remaining[0].laps,undefined);
  assert.equal(remaining[0].externalId,undefined);
  assert.equal((await sendAndroid({...androidBody,export_id:randomUUID(),workouts:[],
    deletions:[{id:androidId,kind:'workout'}]})).status,200);
  assert.deepEqual((await call(on,'GET',path)).body.workouts,[]);
});
