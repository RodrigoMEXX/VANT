import { describe, expect, it } from 'vitest'
import es from '../locales/es.js'

describe('trainer workspace Spanish copy', () => {
  it('translates every new navigation and dashboard label', () => {
    expect(es).toMatchObject({
      Athletes: 'Atletas',
      Programs: 'Programas',
      Calendar: 'Calendario',
      Library: 'Biblioteca',
      Workspace: 'Espacio de trabajo',
      'Trainer workspace': 'Espacio de entrenador',
      'Athlete workspace': 'Espacio de atleta',
      'Trainer shortcuts': 'Accesos del entrenador',
      'Your athletes, programs, and schedule in one place.': 'Tus atletas, programas y calendario en un solo lugar.',
    })
  })
})
