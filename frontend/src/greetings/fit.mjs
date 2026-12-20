// The browser measures the full line, including font fallback, spacing and glyphs.
// Keep the normal size as the ceiling; do not impose a floor that could clip a phrase.
export function fitGreetingSize(max, fits) {
  if (fits(max)) return max
  let low = 0, high = max
  while (high - low > .125) {
    const middle = (low + high) / 2
    if (fits(middle)) low = middle
    else high = middle
  }
  return low
}
