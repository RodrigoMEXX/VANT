import { useState } from 'react'

export default function DraftLabel({ value, onSave, wrap = false, ...props }) {
  const [editing, setEditing] = useState(null)
  const text = editing ?? value
  const shared = {
    ...props,
    value: text,
    onInput: event => {
      const input = event.currentTarget.value
      const next = wrap ? input.replace(/[\r\n]+/g, ' ') : input
      setEditing(next)
      if (next.trim()) onSave(next.trim())
    },
    onBlur: () => setEditing(null),
    onKeyDown: event => {
      if (event.key !== 'Enter') return
      if (wrap) event.preventDefault()
      event.currentTarget.blur()
    },
  }

  if (!wrap) return <input {...shared} />
  return <span className="tr-title-field" data-text={text}><textarea rows={1} {...shared} /></span>
}
