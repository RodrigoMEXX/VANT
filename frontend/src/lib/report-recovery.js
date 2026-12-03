export const RECOVERY_METRICS = [
  { key: 'sleep', label: 'Sleep', unit: 'seconds' },
  { key: 'hrv', label: 'HRV (SDNN)', unit: 'ms' },
  { key: 'restingHr', label: 'Resting heart rate', unit: 'bpm' },
  { key: 'respiratoryRate', label: 'Respiratory rate', unit: 'breaths/min' },
]

export const SLEEP_PHASES = {
  asleep_core: 'Core sleep',
  asleep_deep: 'Deep sleep',
  asleep_rem: 'REM sleep',
  asleep_unspecified: 'Unspecified sleep',
}

const observed = value => Number.isFinite(value) && value > 0 ? value : null

export function reportRecovery(data, { from, to, days }) {
  if (!data) return null
  const daily = (data.daily || []).filter(row => row.d >= from && row.d <= to).map(row => ({
    d: row.d,
    ...Object.fromEntries(RECOVERY_METRICS.map(({ key }) => [key, observed(row[key])])),
    phases: Object.entries(SLEEP_PHASES).flatMap(([key, label]) => {
      const seconds = observed(row.phases?.[key])
      return seconds === null ? [] : [{ label, seconds }]
    }),
  })).filter(row => RECOVERY_METRICS.some(({ key }) => row[key] !== null))
  const metrics = RECOVERY_METRICS.map(metric => {
    const values = daily.flatMap(row => row[metric.key] === null ? [] : [row[metric.key]])
    return { ...metric, observedDays: values.length, selectedDays: days,
      average: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null }
  })
  return { daily, metrics, error: !!data.error, truncated: !!data.truncated }
}
