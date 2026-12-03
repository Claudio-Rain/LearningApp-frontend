// Animated SVG pictures in cards (SMIL: <animate>, <animateTransform>…) are
// stored as data URIs. An <img> plays them but can't be paused or scrubbed,
// so these are shown inline by AnimatedSvg.vue, with a control bar.

export const SVG_DATA_PREFIX = 'data:image/svg+xml;base64,'

export function decodeSvgDataUri(src: string): string {
  const bytes = Uint8Array.from(atob(src.slice(SVG_DATA_PREFIX.length)), c => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

/** True for an SVG data URI that moves. */
export function isAnimatedSvgSrc(src: string | null | undefined): boolean {
  if (!src?.startsWith(SVG_DATA_PREFIX)) return false
  try {
    return /<animate/.test(decodeSvgDataUri(src))
  } catch {
    return false
  }
}
