import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAndroidUpload } from '../sources/android-healthconnect-model.js';
const now=Date.parse('2027-01-02T03:50:00Z'), start=Date.parse('2027-01-01T07:00:00Z'), end=start+7*3600e3;
const options={device:'android-device',zone:'America/Mexico_City',at:now-1000,now,history:true,scopes:['sleep','exercise'],metrics:true};
const sleep={id:'sleep-1',origin:'com.garmin.android.apps.connectmobile',start,end,stages:[{start,end:start+3600e3,stage:'awake'},{start:start+3600e3,end,stage:'asleep_core'}]};
const workout={id:'workout-1',origin:sleep.origin,start:end,end:end+60e3,sport:'running',meters:100,kcal:8,avgHr:120,maxHr:130};
test('normalizes Android rows with distinct identities and actual asleep stages, never awake minutes',()=>{
  const batch=normalizeAndroidUpload({workouts:[workout],sleep:[sleep]},options);
  assert.equal(batch.rows.length,2);
  const [w,s]=batch.rows;
  assert.equal(w.kind,'workout');assert.match(w.id,/^healthconnect:/);assert.equal(w.sport,'run');assert.equal(w.meters,100);assert.equal(w.avgHr,120);
  assert.equal(s.type,'sleep_analysis');assert.equal(s.stage,'asleep_core');assert.equal(s.value,21600);assert.equal(s.d,'2027-01-01');
});
test('requires correct origin, scopes, valid durations and history opt-in',()=>{
  const invalid={...workout,origin:'other.app'};
  const result=normalizeAndroidUpload({workouts:[invalid,workout],sleep:[sleep]}, {...options,scopes:['sleep'],history:false});
  assert.equal(result.rows.length,0);
});
test('does not manufacture sleep stages or unconsented metrics',()=>{
  const result=normalizeAndroidUpload({workouts:[workout],sleep:[{...sleep,stages:[]}]},{...options,metrics:false});
  assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].meters,undefined);assert.equal(result.rows[0].avgHr,undefined);
});
test('rejects values exceeding bounds and conflicting/invalid asleep intervals',()=>{
  const result=normalizeAndroidUpload({workouts:[{...workout,meters:-5,avgHr:400,maxHr:100}],sleep:[{...sleep,stages:[{start:start-1,end,stage:'asleep_core'}]}]},options);
  assert.equal(result.rows.length,1);assert.equal(result.rows[0].meters,undefined);assert.equal(result.rows[0].avgHr,undefined);
});
test('Android RMSSD and resting heart rate remain distinct from Apple SDNN and require recovery consent',()=>{
  const vitals=[{id:'v1',origin:sleep.origin,time:end,type:'hrv_rmssd',value:45},{id:'v2',origin:sleep.origin,time:end,type:'resting_heart_rate',value:53}];
  const body={workouts:[],sleep:[],vitals};
  assert.equal(normalizeAndroidUpload(body,options).rows.length,0);
  const rows=normalizeAndroidUpload(body,{...options,recovery:true}).rows;
  assert.deepEqual(rows.map(r=>[r.type,r.value,r.method]),[['hrv_rmssd',45,'RMSSD'],['resting_heart_rate',53,undefined]]);
});
