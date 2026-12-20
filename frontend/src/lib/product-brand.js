// Keep inherited dictionary keys (and their translations), but render VANT as the product.
// Only transform display templates, before interpolation. User content, URLs, filenames,
// filesystem paths and protocol identifiers must remain unchanged.
export const displayBrand = text => typeof text === 'string' && /open/i.test(text)
  ? text.replace(/(^|[^A-Za-z0-9_./:@-])(?:openGym|OpenGym|[Oo]pen [Gg]ym)(?![_.-][A-Za-z0-9]|:\/\/|[\/@])/g, '$1VANT')
  : text
