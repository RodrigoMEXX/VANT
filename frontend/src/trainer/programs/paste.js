const NUMERIC_COLUMNS = new Set([
  'sets', 'reps', 'load', 'pct1rm', 'rpe', 'rir', 'restSec',
  'distance', 'duration', 'pace', 'speed', 'watts', 'height',
])

const columnKey = column => typeof column === 'string' ? column : column?.key

const valueFor = (key, raw) => {
  const value = String(raw ?? '').trim()
  if (!value) return undefined
  if (!NUMERIC_COLUMNS.has(key)) return value
  const number = Number(value.replace(',', '.'))
  return Number.isFinite(number) ? number : value
}

/** Convert rectangular spreadsheet text into row data. It intentionally creates no identifiers:
 * the editor/model boundary owns identity and validation when these rows are inserted. */
export function parseExercisePaste(text, visibleColumns = []) {
  const columns = visibleColumns.map(columnKey).filter(Boolean)
  if (!columns.length || !String(text ?? '').trim()) return []

  return String(text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => {
      const cells = line.split('\t')
      const row = {}
      columns.forEach((key, index) => {
        const value = valueFor(key, cells[index])
        if (value !== undefined) row[key] = value
      })
      return row
    })
    .filter(row => Object.keys(row).length > 0)
}
