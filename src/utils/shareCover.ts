import type { JSONContent } from '@tiptap/vue-3'
import type { ShareCover } from '@/database/remote/shares'

/*
 * The picture a shared link's preview shows (WhatsApp, X, Telegram...). Cards
 * keep their images as SVG, which those apps don't show, so the card's first
 * image is drawn onto a canvas here and sent as a PNG when the link is made.
 */

// The size link previews are designed around (1.91:1).
const WIDTH = 1200
const HEIGHT = 630
const PADDING = 48

/** The src of the first image in a card's content, if any. */
export function firstImageSrc(node: JSONContent | undefined): string | undefined {
  if (!node) return undefined
  if (node.type === 'image' && typeof node.attrs?.src === 'string' && node.attrs.src) return node.attrs.src
  for (const child of node.content ?? []) {
    const src = firstImageSrc(child)
    if (src) return src
  }
  return undefined
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    // Lets a picture from another site be read back from the canvas, when that
    // site allows it; data: URLs (every SVG in the app) don't need it.
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image failed to load'))
    img.src = src
  })
}

/**
 * The card's first image, centered on a white 1200×630 PNG. Null when the card
 * has no image or it can't be drawn (another site that forbids it); the link
 * then simply has no picture. An animated SVG gives its first frame.
 */
export async function makeShareCover(content: JSONContent | undefined): Promise<ShareCover | null> {
  const src = firstImageSrc(content)
  if (!src) return null
  try {
    const img = await loadImage(src)
    // An SVG without its own size reports 0 (or 150) on some browsers; any
    // ratio then still fits.
    const w = img.naturalWidth || WIDTH
    const h = img.naturalHeight || HEIGHT
    const scale = Math.min((WIDTH - 2 * PADDING) / w, (HEIGHT - 2 * PADDING) / h)
    const dw = w * scale
    const dh = h * scale

    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.drawImage(img, (WIDTH - dw) / 2, (HEIGHT - dh) / 2, dw, dh)

    const dataUrl = canvas.toDataURL('image/png')
    return { data: dataUrl.slice(dataUrl.indexOf(',') + 1), type: 'image/png' }
  } catch (err) {
    console.warn('[share] no cover:', err)
    return null
  }
}
