// Health Connect data is not HealthKit. Validate and namespace Android identities
// independently, then use the same encrypted history/readiness record contract.
import { createHash, randomUUID } from 'node:crypto';
const DAY=86400e3;
const GARMIN='com.garmin.android.apps.connectmobile';
const stages=new Set(['asleep_unspecified','asleep_core','asleep_deep','asleep_rem']);
const sports={running:'run',walking:'walk',cycling:'ride',swimming:'swim',hiking:'hike',rowing:'row',strength:'strength',gym:'strength',hybrid:'hybrid',run:'run',walk:'walk',ride:'ride',swim:'swim',hike:'hike',row:'row'};
const number=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max?v:undefined;
const hash=value=>createHash('sha256').update(value).digest('hex');
const identity=(kind,id)=>'healthconnect:'+hash(JSON.stringify([GARMIN,kind,id]));
export function normalizeAndroidUpload(body,{device,zone,at,now=Date.now(),history=false,scopes=[],metrics=false,recovery=false}) {
  if(!body||typeof body!=='object'||!Array.isArray(body.workouts)||!Array.isArray(body.sleep)||
    (!Array.isArray(body.vitals??[]))||body.workouts.length+body.sleep.length+(body.vitals?.length??0)>500||!Number.isSafeInteger(at)||!Number.isSafeInteger(now))return null;
  let formatter;
  try { formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}); } catch {return null}
  const day=t=>formatter.format(t);
  const from=history?Math.max(at-30*DAY,now-30*DAY):at;
  const valid=(row,max)=>row?.origin===GARMIN&&typeof row.id==='string'&&row.id.length>0&&row.id.length<=200&&
    Number.isSafeInteger(row.start)&&Number.isSafeInteger(row.end)&&row.start>=from&&row.end<=now&&row.end>row.start&&row.end-row.start<=max;
  const rows=[],reconciliation={metrics:{submitted:0,accepted:0,duplicates:0,discarded:0,reasons:{}},workouts:{submitted:0,accepted:0,duplicates:0,discarded:0,reasons:{}},deletions:{submitted:0,accepted:0,duplicates:0,discarded:0,reasons:{}}};
  const base=(row,kind)=>({id:identity(kind,row.id),kind,start:row.start,end:row.end,timezone:zone,d:day(row.start),sourceName:'Garmin Connect',sourceBundle:GARMIN});
  const discard=(c,reason)=>{c.discarded++;c.reasons[reason]=(c.reasons[reason]||0)+1};
  const seen=new Set();
  for(const row of body.workouts){
    const c=reconciliation.workouts;c.submitted++;
    if(!scopes.includes('exercise')){discard(c,'scope_disabled');continue;}
    if(!valid(row,7*DAY)||seen.has('w:'+row.id)){discard(c,'invalid_workout');continue;}
    seen.add('w:'+row.id);
    const seconds=(row.end-row.start)/1000,sport=sports[row.sport]||'other',meters=metrics?number(row.meters,1,1000000):undefined;
    const avgHr=metrics?number(row.avgHr,1,300):undefined,maxHr=metrics?number(row.maxHr,1,300):undefined;
    rows.push({...base(row,'workout'),sport,activity:sport,seconds,meters,kcal:metrics?number(row.kcal,0,30000):undefined,
      avgHr,maxHr:avgHr!=null&&maxHr<avgHr?undefined:maxHr,pace:meters>=50&&['run','walk','hike'].includes(sport)?seconds*1000/meters:undefined});
  }
  for(const row of body.sleep){
    if(!scopes.includes('sleep')||!valid(row,36*3600e3)||seen.has('s:'+row.id)||!Array.isArray(row.stages)||row.stages.length>500)continue;
    seen.add('s:'+row.id);
    // Only explicit slept intervals, not a whole session or time in bed.
    const intervals=row.stages.filter(s=>stages.has(s?.stage)&&Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.end)&&s.start>=row.start&&s.end<=row.end&&s.end>s.start)
      .sort((a,b)=>a.start-b.start||a.end-b.end);
    const awake=row.stages.filter(s=>s?.stage==='awake'&&Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.end)&&s.start>=row.start&&s.end<=row.end&&s.end>s.start);
    let index=0;
    for(const s of intervals){
      const c=reconciliation.metrics;c.submitted++;
      if(awake.some(a=>a.start<s.end&&a.end>s.start)){discard(c,'invalid_sleep');continue;}
      if(rows.length>=500)return null;
      rows.push({...base(row,'metric'),id:identity('sleep',row.id+':'+index++),parentId:identity('sleep-session',row.id),
        type:'sleep_analysis',stage:s.stage,start:s.start,end:s.end,d:day(s.end),value:(s.end-s.start)/1000,unit:'seconds'});
    }
  }
  if(recovery===true&&scopes.includes('sleep'))for(const row of body.vitals??[]){
    const c=reconciliation.metrics;c.submitted++;
    const key='v:'+row?.type+':'+row?.id;
    const value=row?.type==='hrv_rmssd'?number(row.value,3,300):row?.type==='resting_heart_rate'?number(row.value,25,140):undefined;
    if(row?.origin!==GARMIN||typeof row.id!=='string'||!row.id||row.id.length>200||!Number.isSafeInteger(row.time)||row.time<from||row.time>now||value===undefined||seen.has(key)){discard(c,'invalid_metric');continue;}
    if(rows.length>=500)return null;
    seen.add(key);rows.push({...base({...row,start:row.time,end:row.time},'metric'),id:identity(row.type,row.id),type:row.type,value,
      unit:row.type==='hrv_rmssd'?'ms':'count/min',...(row.type==='hrv_rmssd'?{method:'RMSSD'}:{})});
  }
  return {device,exportId:randomUUID(),updated:now,empty:!rows.length,rows,deletions:[],reconciliation};
}
