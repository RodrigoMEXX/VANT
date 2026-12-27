export const DAY = 86400000
export const shift = (date, days) => new Date(Date.parse(date) + DAY * days).toISOString().slice(0, 10)
export const periodOptions = [
  { value: '7', label: '7 days' }, { value: '28', label: '28 days' },
  { value: '90', label: '90 days' }, { value: 'custom', label: 'Custom range' },
]
export const presetRange = (today, period) => ({ from: shift(today, -Number(period)), to: shift(today, -1) })
export const validRange = ({ from, to }, today) => from && to && from <= to && to <= today &&
  (Date.parse(to) - Date.parse(from)) / DAY < 366

// Match the API team reporting window: a seven-day grace period and two
// conservative calendar days for the strict < cutoff and UTC-12. The server
// still decides which occurrences are closed/verified; never infer a rate here.
export const closedAdherenceRange = utcToday => {
  const to = shift(utcToday, -9)
  return { from: shift(to, -6), to }
}
