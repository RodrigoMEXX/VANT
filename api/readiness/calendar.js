const DAY = 86_400_000;
const formats = new Map();

function formatter(zone) {
  if (!formats.has(zone)) {
    if (formats.size >= 64) formats.clear();
    formats.set(zone, new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }));
  }
  return formats.get(zone);
}

export function validZone(value) {
  if (typeof value !== 'string' || !value || value.length > 100) return null;
  try { return formatter(value).resolvedOptions().timeZone; } catch { return null; }
}

export function clockAt(ms, zone) {
  const parts = formatter(zone).format(ms);
  return { date: parts.slice(0, 10), time: parts.slice(12, 20) };
}

export function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

export const shiftDate = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);
export const weekday = date => new Date(date + 'T00:00:00Z').getUTCDay();
export const weekOf = date => shiftDate(date, -((weekday(date) + 6) % 7));

export function atHour(date, hour, zone) {
  const wallTime = Date.parse(date + 'T' + String(hour).padStart(2, '0') + ':00:00Z');
  let instant = wallTime;
  for (let i = 0; i < 4; i++) {
    const local = clockAt(instant, zone);
    const difference = wallTime - Date.parse(local.date + 'T' + local.time + 'Z');
    if (difference === 0) return instant;
    instant += difference;
  }
  return instant;
}
