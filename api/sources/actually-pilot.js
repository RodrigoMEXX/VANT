import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { normalizeBatch } from './healthsync-model.js';
import { createWindow } from '../rate-limit.js';

const STAGING = 'https://vant-stg-web-vant-002-staging.up.railway.app';
const ROOT = '/api/healthsync/actually-pilot';
export const ACTUALLY_PILOT_UPLOAD = 'POST ' + ROOT + '/upload';
const TTL = 45 * 60_000;
const WINDOW = 5 * 60_000;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SHA = value => createHash('sha256').update(value).digest('hex');
const uuidFrom = value => {
  const h = SHA(value);
  return [h.slice(0,8),h.slice(8,12),'4'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-');
};
const activityNames = new Map([
  ['Running','running'],['Walking','walking'],['Cycling','cycling'],['Swimming','swimming'],['Hiking','hiking'],['Rowing','rowing'],
  ['Traditional Strength Training','traditionalStrengthTraining'],['Functional Strength Training','functionalStrengthTraining'],
  ['HIIT','highIntensityIntervalTraining'],['Cross Training','crossTraining'],
]);
const validZone = zone => {
  if (typeof zone !== 'string' || zone.length > 64) return false;
  try { new Intl.DateTimeFormat('en',{timeZone:zone}); return true; } catch { return false; }
};
const numeric = (v, min, max) => v === undefined || typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));

// The provider has no device, timezone, or export IDs. Supply those from the
// authenticated grant, not client input. The pilot stays workout-only; the permanent adapter may explicitly authorize sleep, never quantity metrics or routes.
const sleepStages = new Map([['inBed','in_bed'],['asleep','asleep_unspecified'],['core','asleep_core'],['deep','asleep_deep'],['rem','asleep_rem'],['awake','awake']]);
export function normalizeActuallyWorkouts(body,{device,zone,now=Date.now(),allowSleep=false}) {
  if (!body || body.schema !== 'open-health-export/v1' || body.app?.name !== 'Actually Free Health Data' ||
      !validDate(body.exportedAt) || Date.parse(body.exportedAt)>now+WINDOW || !validZone(zone) ||
      !UUID.test(device || '') || ![body.workouts,body.metrics,body.sleep,body.deleted].every(Array.isArray) ||
      body.metrics.length || (!allowSleep && body.sleep.length) || body.workouts.length+body.sleep.length+body.deleted.length>500 ||
      (body.test!==undefined && body.test!==true) || (body.test===true&&(body.workouts.length||body.sleep.length||body.deleted.length))) return null;
  const workouts=[];
  for(const w of body.workouts) {
    if(!w || typeof w.id!=='string' || !UUID.test(w.id) || typeof w.type!=='string' || !w.type.trim() ||
      w.type.length>80 || /[\u0000-\u001f\u007f]/.test(w.type) || !validDate(w.start)||!validDate(w.end) ||
      Date.parse(w.end)<=Date.parse(w.start)||Date.parse(w.end)>now+WINDOW ||
      typeof w.durationMin!=='number'||!numeric(w.durationMin,1/60,7*1440) ||
      !numeric(w.activeKcal,0,30000)||!numeric(w.distanceKm,0,1000)||!numeric(w.avgHr,1,300)||!numeric(w.maxHr,1,300)||
      Object.hasOwn(w,'route')) return null;
    workouts.push({id:'healthkit:'+w.id.toLowerCase(),activity_type:activityNames.get(w.type)??w.type,
      start_at:w.start,end_at:w.end,duration_seconds:w.durationMin*60,
      distance_meters:w.distanceKm===undefined?undefined:w.distanceKm*1000,active_energy_kcal:w.activeKcal,
      source_name:typeof w.source==='string'?w.source:undefined,
      metadata:{average_heart_rate_bpm:w.avgHr,max_heart_rate_bpm:w.maxHr}});
  }
  const sleep=[];
  for(const row of body.sleep) {
    if(!row || typeof row.id!=='string' || !UUID.test(row.id) || !sleepStages.has(row.stage) ||
       !validDate(row.start)||!validDate(row.end)||Date.parse(row.end)<=Date.parse(row.start)||
       Date.parse(row.end)>now+WINDOW||Date.parse(row.end)-Date.parse(row.start)>36*3600000) return null;
    sleep.push({id:'healthkit:'+row.id.toLowerCase(),type:'sleep_analysis',start_at:row.start,end_at:row.end,
      value:(Date.parse(row.end)-Date.parse(row.start))/1000,unit:'seconds',metadata:{sleep_stage:sleepStages.get(row.stage)},
      source_name:typeof row.source==='string'?row.source:undefined});
  }
  const deletions=[];
  for(const w of body.deleted) {
    if(!w || (w.type!=='workouts' && (!allowSleep || w.type!=='sleep_analysis')) ||typeof w.id!=='string'||!UUID.test(w.id))return null;
    deletions.push({kind:w.type==='workouts'?'workout':'metric',id:'healthkit:'+w.id.toLowerCase()});
  }
  const result=normalizeBatch({device_id:device,export_id:uuidFrom(JSON.stringify(sleep.length?[body.exportedAt,workouts,sleep,deletions]:[body.exportedAt,workouts,deletions])),timezone:zone,
    schema_version:2,source:'ios-healthkit',generated_at:body.exportedAt,
    date_range:{start:body.exportedAt,end:body.exportedAt},workouts,metrics:sleep,deletions},allowSleep?['workouts','recovery']:['workouts']);
  if(!result||result.reconciliation.workouts.discarded||result.reconciliation.metrics.discarded||result.reconciliation.deletions.discarded)return null;
  return {...result,test:body.test===true};
}

export function createActuallyPilot({enabled,origin,now=Date.now,readSession,findUser,sessionVersion,readBody,json,limitAddress}) {
  if(!enabled||origin!==STAGING)return {routes:{},removeUser(){}};
  const pilots=new Map();
  // Process-local key: derive the same scoped credential for an authenticated
  // owner on resume, without storing a plaintext bearer or browser persistence.
  const credentialKey=randomBytes(32);
  const tokenFor=(owner,p)=>'vact1_'+createHmac('sha256',credentialKey)
    .update(JSON.stringify([owner,p.device,p.version,p.expires])).digest('base64url');
  const credentials=(owner,p)=>({token:tokenFor(owner,p),url:origin+ROOT+'/upload',expiresAt:p.expires});
  const ipBudget=createWindow({max:120,windowMs:60000,now});
  const ownerBudget=createWindow({max:120,windowMs:60000,now});
  const prune=()=>{for(const [owner,p] of pilots)if(now()>=p.expires)pilots.delete(owner);};
  // Ephemeral testing only: no persistent health data, no record values outside
  // this receipt, no schema change in the existing HealthSync database.
  const sweep=setInterval(prune,60_000);sweep.unref();
  const get=owner=>{
    prune();
    const p=pilots.get(owner), u=findUser(owner);
    if(!p||!u||u.disabled||p.version!==sessionVersion(u))return null;
    return p;
  };
  const auth=header=>{
    const m=/^Bearer (vact1_[A-Za-z0-9_-]{43})$/.exec(header||'');
    if(!m)return null;
    const digest=SHA(m[1]);
    prune();
    for(const [owner,p] of pilots)if(p.hash===digest&&get(owner)===p)return {owner,p};
    return null;
  };
  const session=handler=>async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const u=readSession(req);
    if(!u||!findUser(u.id))return json(res,401,{error:'unauthorized'});
    return handler(req,res,u);
  };
  const publicStatus=p=>{
    if(!p)return {active:false};
    const r=p.receipts.values().next().value??null;
    return {active:true,expiresAt:p.expires,verified:p.verified,observingSince:p.since,
      receipt:r?{...r,count:p.receipts.size}:null};
  };
  const routes={
    ['POST '+ROOT+'/start']:session(async(req,res,u)=>{
      const b=await readBody(req,4096);
      if(b?.consent!==true||!validZone(b.zone))return json(res,400,{error:'consent-required'});
      if(readSession(req)?.id!==u.id||!findUser(u.id))return json(res,401,{error:'unauthorized'});
      prune();
      if(pilots.size>=100&&!pilots.has(u.id))return json(res,429,{error:'pilot-capacity'});
      const p={device:randomUUID(),version:sessionVersion(u),zone:b.zone,expires:now()+TTL,verified:false,since:null,receipts:new Map()};
      p.hash=SHA(tokenFor(u.id,p));
      pilots.set(u.id,p);
      return json(res,201,credentials(u.id,p));
    }),
    ['GET '+ROOT+'/status']:session((_req,res,u)=>json(res,200,publicStatus(get(u.id)))),
    ['POST '+ROOT+'/credentials']:session((_req,res,u)=>{
      const p=get(u.id);if(!p)return json(res,404,{error:'pilot-expired'});
      return json(res,200,credentials(u.id,p));
    }),
    ['POST '+ROOT+'/observe']:session((_req,res,u)=>{
      const p=get(u.id);if(!p)return json(res,404,{error:'pilot-expired'});
      p.since=now();p.receipts.clear();return json(res,200,publicStatus(p));
    }),
    ['POST '+ROOT+'/stop']:session((_req,res,u)=>{pilots.delete(u.id);return json(res,200,{ok:true});}),
    [ACTUALLY_PILOT_UPLOAD]:async(req,res)=>{
      res.setHeader('Cache-Control','no-store');
      const addressWait=ipBudget.take(limitAddress(req));
      if(addressWait)return json(res,429,{error:'rate-limited'},{'Retry-After':String(addressWait)});
      const initial=auth(req.headers.authorization);
      if(!initial)return json(res,401,{error:'unauthorized'});
      const wait=ownerBudget.take(initial.owner);
      if(wait)return json(res,429,{error:'rate-limited'},{'Retry-After':String(wait)});
      const body=await readBody(req,256*1024);
      const current=auth(req.headers.authorization);
      if(!current||current.p!==initial.p)return json(res,401,{error:'unauthorized'});
      const p=current.p, at=now();
      const batch=normalizeActuallyWorkouts(body,{device:p.device,zone:p.zone,now:at});
      if(!batch)return json(res,422,{error:'invalid-or-out-of-scope-payload'});
      p.verified=true;
      if(p.since!==null&&at-p.since<=WINDOW){
        for(const row of batch.deletions)p.receipts.delete(SHA(row.id));
        for(const row of batch.rows) {
          const key=SHA(row.id);
          if(row.end<p.since||row.end>at||p.receipts.has(key)||p.receipts.size>=20)continue;
          p.receipts.set(key,{sport:row.sport,endedAt:row.end,receivedAt:at,endToServerSeconds:(at-row.end)/1000,
            durationSeconds:row.seconds,distanceMeters:row.meters,kcal:row.kcal,avgHr:row.avgHr,maxHr:row.maxHr});
        }
      }
      return json(res,200,{ok:true,test:batch.test,received:batch.rows.length});
    },
  };
  return {routes,removeUser:owner=>pilots.delete(owner)};
}
