// Older accounts may have inherited Small. Leave saved data intact until a new choice is made.
export const workoutMediaSize = s => s?.gifSizeChosen === true && (s.gifSize === 'mini' || s.gifSize === 'off') ? s.gifSize : 'full'
