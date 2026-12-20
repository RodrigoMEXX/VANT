// Framework-agnostic reference. No dependencies, AI, network or implicit storage.
export const MOTION = Object.freeze({ sweep: 800, pause: 350, total: 1950 });
export function localDay(date = new Date(), timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {year:'numeric',month:'2-digit',day:'2-digit', ...(timeZone ? {timeZone} : {})}).formatToParts(date);
  const p = Object.fromEntries(parts.map(({type,value})=>[type,value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function contextFromSignals(s = {}) {
  // Only explicit, reliable flags. Missing data is not a rest day.
  if (s.plannedRest === true) return 'recovery';
  if (s.confirmedReturn === true) return 'return';
  if (s.hasPlannedSessions === true) return 'training';
  return 'unknown';
}
export function greetingName(user) {
  const alias = typeof user?.preferredName === 'string' ? user.preferredName.trim() : '';
  const registered = typeof user?.name === 'string' ? user.name.trim().split(/\s+/u)[0] : '';
  return Array.from(alias || registered || 'Atleta').slice(0, 10).join('');
}
export function confirmedGreetingReturn(history, day) {
  const last = history.filter(row => row.day < day).map(row => row.day).sort().at(-1);
  return !!last && (Date.parse(day) - Date.parse(last)) / 86400000 >= 14;
}
export function renderParts(g, name) {
  if (typeof name !== 'string' || !name.trim()) return null;
  // Function replacement preserves literal dollar signs in names.
  return g.parts.map(p=>p.replaceAll('{name}',()=>name));
}
export function eligible(g, context) {
  if (context === 'recovery') return ['recovery','general'].includes(g.category);
  if (context === 'return') return ['return','general','discipline'].includes(g.category);
  if (context === 'training' || context === 'competition') return ['training','competition','general','discipline'].includes(g.category);
  return ['general','discipline'].includes(g.category);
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
  const preferred = g=>context==='training' ? ['training','competition'].includes(g.category) : g.category===context;
  // Never-used > context match > deterministic daily shuffle. Used: least recently shown.
  candidates.sort((a,b)=>Number(seen.has(a.id))-Number(seen.has(b.id)) ||
    (seen.has(a.id)&&seen.has(b.id)?seen.get(a.id).localeCompare(seen.get(b.id)):0) ||
    Number(preferred(b))-Number(preferred(a)) || hash(`${athleteId}|${day}|${a.id}`)-hash(`${athleteId}|${day}|${b.id}`) || a.id.localeCompare(b.id));
  const greeting = candidates[0];
  return greeting ? {greeting,entry:{day,id:greeting.id},reused:false} : null;
}
