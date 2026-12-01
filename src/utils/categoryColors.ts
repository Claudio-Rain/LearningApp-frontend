// Colors offered for categories. Shared by the collections view (picked by
// hand) and bulk insert (assigned by position, so new ones don't all match).
// Cool tones first, then warm ones.
export const CATEGORY_SWATCHES = [
  '#512BD4', '#0078D4', '#29B6F6', '#3949AB', '#00897B', '#42B883', '#8E24AA',
  '#546E7A', '#EC407A', '#FF7043', '#FFA726', '#D32F2F', '#C2185B', '#5D4037'
]

export const DEFAULT_CATEGORY_COLOR = CATEGORY_SWATCHES[0]!

/** The swatch for the next category, cycling through the palette. */
export const swatchFor = (index: number): string =>
  CATEGORY_SWATCHES[index % CATEGORY_SWATCHES.length]!

/**
 * Icons a category can show instead of its dot. The heart brings the 'love'
 * effect unless another is picked (see categoryEffects.ts).
 */
export const LOVED_ICON = 'mdi-heart'

export const CATEGORY_ICONS = [
  LOVED_ICON, 'mdi-dot-net', 'mdi-microsoft-azure', 'mdi-vuejs', 'mdi-language-cpp',
  'mdi-robot-outline', 'mdi-translate', 'mdi-calculator-variant-outline', 'mdi-function-variant',
  'mdi-atom', 'mdi-flask-outline', 'mdi-book-open-variant', 'mdi-code-braces', 'mdi-school-outline'
]


/** "#RRGGBB" to an rgba() string at the given opacity. */
export const hexToRgba = (hex: string, alpha: number): string => {
  const h = hex.replace('#', '')
  const r = parseInt(h.substring(0, 2), 16)
  const g = parseInt(h.substring(2, 4), 16)
  const b = parseInt(h.substring(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
