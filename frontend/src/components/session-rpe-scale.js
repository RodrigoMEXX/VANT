export const scores = Array.from({ length: 11 }, (_, index) => index)
export const gradient = ['var(--green)', 'var(--yellow)', 'var(--red)']
export const descriptor = value => {
  if (value === 0) return 'No effort'
  if (value <= 2) return 'Light effort'
  if (value <= 5) return 'Moderate effort'
  if (value <= 7) return 'Hard effort'
  if (value <= 9) return 'Very hard effort'
  return 'Maximal effort'
}
export const colorAt = value => value <= 2 ? gradient[0] : value <= 5 ? gradient[1] : value <= 7 ? 'var(--orange)' : gradient[2]

