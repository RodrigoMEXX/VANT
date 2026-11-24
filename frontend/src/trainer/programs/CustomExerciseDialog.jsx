import { useState } from 'react'

export default function CustomExerciseDialog({ initialName, onCancel, onSave }) {
  const [form, setForm] = useState({ name: initialName, muscle: '', equipment: '', video: '' })
  const field = key => ({
    value: form[key],
    onInput: event => setForm(current => ({ ...current, [key]: event.currentTarget.value })),
  })

  return (
    <div className="tr-dialog-backdrop">
      <section className="tr-custom-dialog" role="dialog" aria-modal="true" aria-label="Completar ficha del ejercicio">
        <h2>Completar ficha</h2>
        <label>Nombre<input name="name" autoFocus {...field('name')} /></label>
        <label>Grupo muscular<input name="muscle" {...field('muscle')} /></label>
        <label>Equipo<input name="equipment" {...field('equipment')} /></label>
        <label>Video<input name="video" type="url" placeholder="https://…" {...field('video')} /></label>
        <div className="tr-dialog-actions">
          <button type="button" onClick={onCancel}>Cancelar</button>
          <button type="button" className="primary" onClick={() => form.name.trim() && onSave({
            name: form.name.trim(), muscle: form.muscle.trim(), equipment: form.equipment.trim(), video: form.video.trim(),
          })}>Guardar ejercicio</button>
        </div>
      </section>
    </div>
  )
}
