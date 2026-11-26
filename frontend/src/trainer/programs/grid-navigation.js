const containerOf = target => target.closest('[data-grid-navigation]')
const rowFields = row => [...(row?.querySelectorAll('[data-grid-input]') || [])]

export function moveSequentialFocus(event, direction) {
  const fields = [...(containerOf(event.currentTarget)?.querySelectorAll('[data-grid-input]') || [])]
  const next = fields[fields.indexOf(event.currentTarget) + direction]
  if (event.key === 'Tab' && !next) return
  event.preventDefault()
  next?.focus()
}

export function moveGridFocus(event, rowDelta, columnDelta) {
  event.preventDefault()
  const rows = [...(containerOf(event.currentTarget)?.querySelectorAll('tbody tr') || [])]
    .filter(row => rowFields(row).length)
  const row = event.currentTarget.closest('tr')
  const rowIndex = rows.indexOf(row)
  const fields = rowFields(row)
  const columnIndex = fields.indexOf(event.currentTarget)
  const targetRow = rows[Math.max(0, Math.min(rows.length - 1, rowIndex + rowDelta))]
  const targetFields = rowFields(targetRow)
  const sameField = rowDelta && targetFields.find(field => field.dataset.field === event.currentTarget.dataset.field)
  const targetColumn = Math.max(0, Math.min(targetFields.length - 1, columnIndex + columnDelta))
  ;(sameField || targetFields[targetColumn])?.focus()
}

export function onGridFieldKeyDown(event) {
  if (event.key === 'Enter') moveSequentialFocus(event, event.shiftKey ? -1 : 1)
  else if (event.key === 'Tab') moveSequentialFocus(event, event.shiftKey ? -1 : 1)
  else if (event.currentTarget.tagName === 'SELECT') return
  else if (event.key === 'ArrowUp') moveGridFocus(event, -1, 0)
  else if (event.key === 'ArrowDown') moveGridFocus(event, 1, 0)
  else if (event.key === 'ArrowLeft') moveGridFocus(event, 0, -1)
  else if (event.key === 'ArrowRight') moveGridFocus(event, 0, 1)
}
