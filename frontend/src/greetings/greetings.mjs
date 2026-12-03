// Framework-agnostic reference. No dependencies, AI, network or implicit storage.
export const MOTION = Object.freeze({ sweep: 420, pause: 180, total: 1020 });
export function localDay(date = new Date(), timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {year:'numeric',month:'2-digit',day:'2-digit', ...(timeZone ? {timeZone} : {})}).formatToParts(date);
  const p = Object.fromEntries(parts.map(({type,value})=>[type,value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function contextFromSignals(s = {}) {
  // Only explicit, reliable flags. Missing data is not a rest day.
  if (s.competitionToday === true) return 'competition';
  if (s.plannedRest === true) return 'recovery';
  if (s.newPersonalBest === true) return 'progress';
  if (s.allPlannedSessionsCompleted === true && s.hasPlannedSessions === true) return 'completed';
  if (s.confirmedReturn === true && s.hasPlannedSessions === true) return 'return';
  if (s.hasPlannedSessions === true) return 'training';
  return 'unknown';
}
export function renderParts(g, name) {
  if (typeof name !== 'string' || !name.trim()) return null;
  // Function replacement preserves literal dollar signs in names.
  return g.parts.map(p=>p.replaceAll('{name}',()=>name));
}
export function eligible(g, context) {
  if (g.neutral_fallback === true) return true;
  if (context === 'training') return ['general','discipline','humor'].includes(g.category);
  return g.category === context;
}
function hash(s) { let h=2166136261; for (const c of s) { h ^= c.codePointAt(0); h=Math.imul(h,16777619); } return h>>>0; }
export function chooseGreeting({catalog, athleteId, name, day, context='unknown', history=[], fits=()=>true}) {
  if (!athleteId || !day || typeof name !== 'string' || !name.trim()) return null;
  const rows = Array.isArray(catalog) ? catalog : catalog.greetings;
  const byId = new Map(rows.map(g=>[g.id,g]));
  const existing = history.find(h=>h.day===day);
  if (existing && byId.has(existing.id)) return {greeting:byId.get(existing.id), entry:existing, reused:true};
  const prior = history.filter(h=>h.day<day).sort((a,b)=>b.day.localeCompare(a.day));
  const last = prior[0]?.id;
  const seen = new Map();
  for (const h of prior) if (!seen.has(h.id)) seen.set(h.id,h.day);
  const valid = rows.filter(g=>eligible(g,context));
  const fitting = valid.filter(g=>fits(renderParts(g,name)));
  // If no phrase fits at the minimum font, use shortest safe phrase and let layout wrap.
  const pool = fitting.length ? fitting : valid.filter(g=>g.fixed_text_chars===Math.min(...valid.map(x=>x.fixed_text_chars)));
  const nonConsecutive = pool.filter(g=>g.id!==last);
  const candidates = nonConsecutive.length ? nonConsecutive : pool;
  const preferred = g=>context==='training' ? ['general','discipline','humor'].includes(g.category) : g.category===context;
  // Never-used > context match > deterministic daily shuffle. Used: least recently shown.
  candidates.sort((a,b)=>Number(seen.has(a.id))-Number(seen.has(b.id)) ||
    (seen.has(a.id)&&seen.has(b.id)?seen.get(a.id).localeCompare(seen.get(b.id)):0) ||
    Number(preferred(b))-Number(preferred(a)) || hash(`${athleteId}|${day}|${a.id}`)-hash(`${athleteId}|${day}|${b.id}`) || a.id.localeCompare(b.id));
  const greeting = candidates[0];
  return greeting ? {greeting,entry:{day,id:greeting.id},reused:false} : null;
}
