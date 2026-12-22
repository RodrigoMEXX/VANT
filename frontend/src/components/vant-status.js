/* VANT STATUS — isolated UI renderer, no network or metric calculations. */
const NS = 'http://www.w3.org/2000/svg';
const COLORS = Object.freeze({ sleep:'#4DA3FF', high:'#3DDC84', moderate:'#F5C451', low:'#FF5A5F', neutral:'#A4ABB3' });
const DEMAND_STOPS = Object.freeze(['#F4DC89','#F6B94D','#FF963D','#FF692E','#F04432']);
const mounted = new WeakMap();
const COPY = {
  en: { sleep:'Sleep', readiness:'Readiness', demand:'Demand', missing:'No data', partial:'Partial', stale:'Not up to date', loading:'Loading', error:'Unavailable', today:'Today', high:'High readiness', moderate:'Moderate readiness', low:'Low readiness', unknown:'Readiness', open:'Open', summary:'Open VANT Status' },
  es: { sleep:'Sueño', readiness:'Preparación', demand:'Exigencia', missing:'Sin datos', partial:'Parcial', stale:'Sin actualizar', loading:'Cargando', error:'No disponible', today:'Hoy', high:'Preparación alta', moderate:'Preparación moderada', low:'Preparación baja', unknown:'Preparación', open:'Abrir', summary:'Abrir VANT Status' }
};
const clamp = n => Math.min(1, Math.max(0, n));
const valid = n => typeof n === 'number' && Number.isFinite(n);
// Interpolate RGB channels continuously across equally spaced normalized stops.
// This is a magnitude encoding, not a training-quality or risk classification.
function demandColor(fraction) {
  if (!valid(fraction)) return COLORS.neutral;
  const x = clamp(fraction) * (DEMAND_STOPS.length - 1);
  const i = Math.min(Math.floor(x), DEMAND_STOPS.length - 2);
  const t = x - i;
  const rgb = [1,3,5].map(k => Math.round(parseInt(DEMAND_STOPS[i].slice(k,k+2),16)*(1-t) + parseInt(DEMAND_STOPS[i+1].slice(k,k+2),16)*t));
  return '#' + rgb.map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
}
function normalize(key, raw = {}) {
  raw = raw || {};
  const status = ['missing','loading','error','stale','partial'].includes(raw.status) ? raw.status : 'ready';
  const hasValue = valid(raw.value) && raw.value >= 0 && (status === 'ready' || status === 'stale' || status === 'partial');
  const max = key === 'demand' ? raw.max : 100;
  const fraction = hasValue && valid(max) && max > 0 ? clamp(raw.value / max) : null;
  const band = ['high','moderate','low'].includes(raw.band) ? raw.band : 'unknown';
  const color = key === 'readiness' ? (COLORS[band] || COLORS.neutral) : key === 'demand' ? demandColor(fraction) : COLORS.sleep;
  return { key, scale: raw.unit === 'index_0_21' ? 1 : 10, value: hasValue ? raw.value : null, fraction, band, color, status: !hasValue && (status === 'ready' || status === 'stale' || status === 'partial') ? 'missing' : status, unit: key === 'demand' ? '' : '%' };
}
function formatMetric(m, lang) {
  if (m.value === null) return '—';
  const number = new Intl.NumberFormat(lang === 'es' ? 'es-MX' : 'en-US', {maximumFractionDigits: m.key === 'demand' ? 2 : 0, minimumFractionDigits:0}).format(m.key === 'demand' ? m.value / m.scale : m.value);
  return number + m.unit;
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function svgEl(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k,v]) => e.setAttribute(k,String(v)));
  return e;
}
function ring() {
  const wrap = el('span','vs-ring');
  const svg = svgEl('svg',{viewBox:'0 0 100 100','aria-hidden':'true',focusable:'false'});
  svg.append(svgEl('circle',{cx:50,cy:50,r:42,fill:'none',class:'vs-track','stroke-width':7}));
  const arc = svgEl('circle',{cx:50,cy:50,r:42,fill:'none','stroke-width':7,'stroke-linecap':'round',pathLength:100,'stroke-dasharray':'0 100',transform:'rotate(-90 50 50)',class:'vs-arc',opacity:0});
  svg.append(arc);
  const value = el('span','vs-value');
  wrap.append(svg,value);
  return {wrap,arc,value};
}
function mount(container, options = {}) {
  if (!container || typeof container.replaceChildren !== 'function') throw new TypeError('VantStatus.mount needs a DOM element');
  const lang = /^es(?:-|$)/i.test(options.locale || '') ? 'es' : 'en';
  const t = COPY[lang];
  const data = options.metrics || {};
  const updates = [];
  const card = el('section','vs-card');
  card.setAttribute('aria-label','VANT STATUS'); card.lang = lang;
  const header = el(typeof options.onOpen === 'function' ? 'button' : 'div','vs-header');
  if (header.tagName === 'BUTTON') {
    header.type='button'; header.setAttribute('aria-label',t.summary); header.addEventListener('click',options.onOpen);
  }
  header.append(el('span','vs-title','VANT STATUS'));
  if (header.tagName === 'BUTTON') {
    const arrow = svgEl('svg',{viewBox:'0 0 24 24',width:18,height:18,'aria-hidden':'true',fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round'});
    arrow.append(svgEl('path',{d:'m9 6 6 6-6 6'})); header.append(arrow);
  }
  if (!options.singleReadiness) card.append(header);
  const grid = el('div','vs-grid');
  for (const key of options.singleReadiness ? ['readiness'] : ['sleep','readiness','demand']) {
    const interactive = typeof options.onMetric === 'function' && (!options.canOpenMetric || options.canOpenMetric(key));
    const item = el(interactive?'button':'div','vs-metric');
    if (interactive) { item.type='button'; item.addEventListener('click',()=>options.onMetric(key)); }
    else item.setAttribute('role','group');
    const label = t[key];
    const {wrap,arc,value} = ring();
    const note = el('span','vs-note'); note.hidden = true;
    item.append(wrap,el('span','vs-label',label),note);
    let previous;
    function paint(raw, initial=false) {
      const m = normalize(key,raw);
      const snapshot = JSON.stringify(m);
      if (snapshot === previous) return;
      previous = snapshot;
      if (!initial) arc.classList.add('vs-arc--updated');
      arc.setAttribute('stroke',m.color);
      arc.setAttribute('stroke-dasharray',`${(m.fraction || 0)*100} 100`);
      arc.setAttribute('opacity',m.fraction > 0 ? '1' : '0');
      value.textContent = formatMetric(m,lang);
      value.classList.toggle('vs-value--compact',value.textContent.length > 5);
      // The athlete wants a clean Demand ring. Preserve partial coverage in
      // its accessible name and tooltip; only remove the redundant visual label.
      const quietPartial = key === 'demand' && m.status === 'partial';
      note.hidden = m.status === 'ready' || quietPartial;
      if (quietPartial) item.title = t.partial;
      else item.removeAttribute('title');
      note.textContent = note.hidden ? '' : t[m.status];
      const accessible = [label, m.value === null ? t[m.status] : formatMetric(m,lang), m.value !== null && m.status !== 'ready' ? t[m.status] : '', key==='readiness' && m.value !== null && m.band !== 'unknown' ? t[m.band] : ''].filter(Boolean).join(', ');
      item.setAttribute('aria-label',interactive ? `${t.open}: ${accessible}` : accessible);
    }
    paint(data[key],true);
    updates.push(next=>paint(next[key]));
    grid.append(item);
  }
  card.append(grid);
  container.replaceChildren(card);
  mounted.set(container,{card,updates});
  return card;
}
// Full metrics snapshot; preserves DOM/focus and animates color/length in place.
function update(container, metrics = {}) {
  const entry = mounted.get(container);
  if (!entry || entry.card.parentNode !== container) throw new Error('Mount VANT STATUS before updating');
  entry.updates.forEach(fn=>fn(metrics || {}));
  return entry.card;
}
export { mount, update, normalize, formatMetric, demandColor, DEMAND_STOPS, COLORS, COPY };
