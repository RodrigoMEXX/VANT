import { useState } from 'react'

export default function DraftLabel({ value, onSave, ...props }) {
  const [editing, setEditing] = useState(null)
  return <input {...props} value={editing ?? value}
    onInput={event => {
      const text = event.currentTarget.value
      setEditing(text)
      if (text.trim()) onSave(text.trim())
    }}
    onBlur={() => setEditing(null)}
    onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
}
