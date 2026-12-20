import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {chooseGreeting,renderParts,localDay,eligible,contextFromSignals,MOTION} from '../greetings.mjs';
const catalog=JSON.parse(fs.readFileSync(new URL('../greetings.es-MX.json',import.meta.url)));const rows=catalog.greetings;const base={catalog,athleteId:'a',name:'María José $&',day:'2026-12-03',context:'training'};
test('100 unique IDs and templates, exact two parts and one placeholder',()=>{assert.equal(rows.length,100);assert.equal(new Set(rows.map(g=>g.id)).size,100);assert.equal(new Set(rows.map(g=>g.template.toLowerCase())).size,100);for(const g of rows){assert.equal(g.parts.length,2);assert.equal(g.parts.join(' '),g.template);assert.equal(g.template.split('{name}').length,2);assert.ok(g.parts[g.name_position==='first'?0:1].includes('{name}'));assert.ok(renderParts(g,base.name).join(' ').includes(base.name));}});
test('category counts and neutral pool',()=>{for(const [k,v] of Object.entries(catalog.category_counts))assert.equal(rows.filter(g=>g.category===k).length,v);assert.equal(rows.filter(g=>g.category==='general').length,20)});
test('daily stable even when context or width changes',()=>{const a=chooseGreeting(base);const b=chooseGreeting({...base,context:'recovery',history:[a.entry],fits:()=>false});assert.equal(a.greeting.id,b.greeting.id);assert.equal(b.reused,true)});
test('all contexts exhaust fitting unused pool before repeat; never consecutive when alternatives exist',()=>{for(const context of ['training','competition','recovery','completed','progress','return','unknown']){const history=[];const count=rows.filter(g=>eligible(g,context)).length;for(let i=0;i<count+2;i++){const day=new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);const r=chooseGreeting({...base,context,day,history});assert.ok(eligible(r.greeting,context));if(i<count)assert.ok(!history.some(h=>h.id===r.greeting.id));if(i)assert.notEqual(r.greeting.id,history.at(-1).id);history.push(r.entry);}}});
test('shorter fitting option, fallback and missing name',()=>{const r=chooseGreeting({...base,fits:p=>p.join(' ').length<23});assert.ok(renderParts(r.greeting,base.name).join(' ').length<23);assert.ok(chooseGreeting({...base,fits:()=>false}));assert.equal(chooseGreeting({...base,name:''}),null)});
test('explicit context and local date',()=>{assert.equal(contextFromSignals({}), 'unknown');assert.equal(contextFromSignals({plannedRest:true}), 'recovery');assert.equal(contextFromSignals({allPlannedSessionsCompleted:true}), 'unknown');assert.equal(localDay(new Date('2026-12-04T03:00:00Z'),'America/Mexico_City'),'2026-12-03');assert.equal(MOTION.sweep*2+MOTION.pause,MOTION.total)});
test('new catalog replaces 500 templates with exactly 100 versioned unique templates', () => {
  assert.equal(catalog.schema_version, 2)
  assert.equal(rows.length, 100)
  assert.ok(rows.every(g => g.id.startsWith('WEL-')))
  assert.ok(rows.some(g => g.template === 'Tú vs tú, {name}'))
})
test('planned rest excludes training and competition and confirmed return needs no training', () => {
  assert.equal(contextFromSignals({ plannedRest:true, hasPlannedSessions:true }), 'recovery')
  assert.equal(contextFromSignals({ confirmedReturn:true }), 'return')
  assert.ok(!eligible({category:'competition'}, 'recovery'))
  assert.ok(eligible({category:'competition'}, 'training'))
  assert.ok(!eligible({category:'return'}, 'unknown'))
})
