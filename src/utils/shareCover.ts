import type { JSONContent } from '@tiptap/vue-3'
import type { ShareCover } from '@/database/remote/shares'

/*
 * Pictures of a card for sharing, drawn on a canvas:
 * - the cover a shared link's preview shows (WhatsApp, X, Telegram, Discord...):
 *   the card's first image, or, for a card without one, its question on a
 *   dark background with a soft colour wash;
 * - "Send as image": a portrait picture (collection, question, first image and
 *   the link) that goes to any app as a photo, previews or not.
 * Cards keep their images as SVG, which those apps don't show, hence PNG.
 */

// The size link previews are designed around (1.91:1).
const WIDTH = 1200
const HEIGHT = 630
const PADDING = 48

// Portrait 4:5, what phones show biggest in a chat.
const IMAGE_W = 1080
const IMAGE_H = 1350

const BG = '#1A1B26'
const WASH_A = '122, 162, 247' // #7AA2F7
const WASH_B = '187, 154, 247' // #BB9AF7
const TEXT = '#F2F3F8'
const SUBTEXT = '#C0C5DA'
const ACCENT = '#7AA2F7'
const FONT = '"Vazirmatn Arabic", Roboto, "Segoe UI", system-ui, sans-serif'

export interface CardPicture {
  title: string
  collectionTitle?: string
  content?: JSONContent
  /** The shared link, written at the bottom of "Send as image". */
  url?: string
}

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

/** A bilingual title ("پرسش؟ / Question?") as its parts, $math$ delimiters dropped. */
export function titleParts(title: string): string[] {
  return title
    .replace(/\$([^$]+)\$/g, '$1')
    .split(/\s+\/\s+/)
    .map(s => s.trim())
    .filter(Boolean)
}

/** Whether a line reads right to left: its first letter is Hebrew/Arabic script. */
export function isRtl(text: string): boolean {
  const m = /\p{L}/u.exec(text)
  return !!m && /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/.test(m[0])
}

/** Words into lines no wider than maxWidth; past maxLines the last one ends in "…". */
export function wrapWords(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (!line || measure(next) <= maxWidth) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  let last = kept[maxLines - 1]!
  while (last.includes(' ') && measure(`${last}…`) > maxWidth) last = last.slice(0, last.lastIndexOf(' '))
  kept[maxLines - 1] = `${last}…`
  return kept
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

async function cardImage(content: JSONContent | undefined): Promise<HTMLImageElement | null> {
  const src = firstImageSrc(content)
  if (!src) return null
  try {
    return await loadImage(src)
  } catch (err) {
    console.warn('[share] image not drawn:', err)
    return null
  }
}

function canvas2d(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  return { canvas, ctx }
}

// Dark, with two soft washes of colour from opposite corners.
function background(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, w, h)
  const wash = (x: number, y: number, r: number, rgb: string, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(${rgb}, ${alpha})`)
    g.addColorStop(1, `rgba(${rgb}, 0)`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
  wash(w * 0.1, h * 0.05, Math.max(w, h) * 0.75, WASH_A, 0.3)
  wash(w * 0.95, h * 0.95, Math.max(w, h) * 0.7, WASH_B, 0.22)
}

// The fonts the page has may not be loaded yet (Vazirmatn only loads for Persian).
async function loadFonts(text: string) {
  try {
    await Promise.all([document.fonts.load(`700 40px ${FONT}`, text), document.fonts.load(`500 40px ${FONT}`, text)])
  } catch {
    // Falls back to the system font.
  }
}

/**
 * Lines of text from `top` down, each laid out right to left when its text is
 * Persian/Arabic. Returns where the block ends.
 */
function textBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  o: { x: number; top: number; width: number; size: number; weight: number; color: string; maxLines: number; lineHeight?: number }
): number {
  ctx.font = `${o.weight} ${o.size}px ${FONT}`
  ctx.fillStyle = o.color
  ctx.textBaseline = 'top'
  const rtl = isRtl(text)
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textAlign = rtl ? 'right' : 'left'
  const step = o.size * (o.lineHeight ?? 1.3)
  const lines = wrapWords(s => ctx.measureText(s).width, text, o.width, o.maxLines)
  lines.forEach((line, i) => ctx.fillText(line, rtl ? o.x + o.width : o.x, o.top + i * step))
  return o.top + lines.length * step
}

/** The largest size (down to `min`) at which the text fits in maxLines. */
function fitSize(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number, max: number, min: number, weight: number) {
  for (let size = max; size > min; size -= 4) {
    ctx.font = `${weight} ${size}px ${FONT}`
    const all = wrapWords(s => ctx.measureText(s).width, text, width, 99)
    if (all.length <= maxLines) return size
  }
  return min
}

// The question, its first part big and the rest (the translation) as a subtitle.
function question(ctx: CanvasRenderingContext2D, title: string, x: number, top: number, width: number, big: number, maxLines: number) {
  const [main = title, ...rest] = titleParts(title)
  const size = fitSize(ctx, main, width, maxLines, big, Math.round(big * 0.6), 700)
  let y = textBlock(ctx, main, { x, top, width, size, weight: 700, color: TEXT, maxLines, lineHeight: 1.25 })
  for (const part of rest) {
    y += size * 0.35
    y = textBlock(ctx, part, { x, top: y, width, size: Math.round(size * 0.6), weight: 500, color: SUBTEXT, maxLines: 2 })
  }
  return y
}

/**
 * Draws a block (on the background) centred between `from` and `to`: drawn
 * once at the top to learn its height, then again in the middle.
 */
function centered(
  ctx: CanvasRenderingContext2D, w: number, h: number, from: number, to: number, draw: (top: number) => number
) {
  background(ctx, w, h)
  const end = draw(from)
  const spare = to - end
  if (spare <= 0) return
  background(ctx, w, h)
  draw(from + spare / 2)
}

function kicker(ctx: CanvasRenderingContext2D, text: string | undefined, x: number, top: number, width: number, size: number) {
  if (!text) return top
  return textBlock(ctx, text, { x, top, width, size, weight: 600, color: ACCENT, maxLines: 1 })
}

// The image on a white rounded panel (card drawings are made for a light page).
function imagePanel(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = '#FFFFFF'
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 24)
  ctx.fill()
  const pad = 32
  // An SVG without its own size reports 0 (or 150) on some browsers; any ratio then still fits.
  const iw = img.naturalWidth || w
  const ih = img.naturalHeight || h
  const scale = Math.min((w - 2 * pad) / iw, (h - 2 * pad) / ih)
  ctx.drawImage(img, x + (w - iw * scale) / 2, y + (h - ih * scale) / 2, iw * scale, ih * scale)
}

function toPng(canvas: HTMLCanvasElement): ShareCover {
  const dataUrl = canvas.toDataURL('image/png')
  return { data: dataUrl.slice(dataUrl.indexOf(',') + 1), type: 'image/png' }
}

/**
 * The link preview's picture, 1200×630: the card's first image centered on
 * white, or the question on the dark wash when there's no image (or it can't
 * be drawn). Null only when the canvas itself fails.
 */
export async function makeShareCover(card: CardPicture): Promise<ShareCover | null> {
  try {
    const img = await cardImage(card.content)
    const { canvas, ctx } = canvas2d(WIDTH, HEIGHT)
    if (img) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, WIDTH, HEIGHT)
      const iw = img.naturalWidth || WIDTH
      const ih = img.naturalHeight || HEIGHT
      const scale = Math.min((WIDTH - 2 * PADDING) / iw, (HEIGHT - 2 * PADDING) / ih)
      ctx.drawImage(img, (WIDTH - iw * scale) / 2, (HEIGHT - ih * scale) / 2, iw * scale, ih * scale)
      return toPng(canvas)
    }

    await loadFonts(`${card.title} ${card.collectionTitle ?? ''}`)
    const x = 80
    const width = WIDTH - 2 * x
    centered(ctx, WIDTH, HEIGHT, 64, HEIGHT - 64, top =>
      question(ctx, card.title, x, kicker(ctx, card.collectionTitle, x, top, width, 30) + 36, width, 68, 3)
    )
    return toPng(canvas)
  } catch (err) {
    console.warn('[share] no cover:', err)
    return null
  }
}

/** "Send as image": a portrait picture of the card's front, with the link to its answer. */
export async function makeCardImage(card: CardPicture): Promise<{ jpeg: Blob; png: Blob }> {
  const img = await cardImage(card.content)
  await loadFonts(`${card.title} ${card.collectionTitle ?? ''}`)
  const { canvas, ctx } = canvas2d(IMAGE_W, IMAGE_H)

  const x = 84
  const width = IMAGE_W - 2 * x
  const footer = IMAGE_H - 160
  const heading = (top: number) =>
    question(ctx, card.title, x, kicker(ctx, card.collectionTitle, x, top, width, 32) + 40, width, img ? 64 : 80, img ? 4 : 7)

  if (img) {
    background(ctx, IMAGE_W, IMAGE_H)
    const top = heading(96) + 56
    const h = footer - 56 - top
    if (h > 160) imagePanel(ctx, img, x, top, width, h)
  } else {
    centered(ctx, IMAGE_W, IMAGE_H, 96, footer - 40, heading)
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, footer)
  ctx.lineTo(x + width, footer)
  ctx.stroke()
  // A quiet invitation, then where the answer is.
  const link = card.url?.replace(/^https?:\/\//, '')
  const after = textBlock(ctx, "Curious? That's how it starts.", {
    x, top: footer + 30, width, size: 32, weight: 600, color: TEXT, maxLines: 1
  })
  if (link) {
    textBlock(ctx, `→ ${link}`, { x, top: after + 6, width, size: 26, weight: 500, color: ACCENT, maxLines: 1 })
  }

  const blob = (type: string, quality?: number) =>
    new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('no image'))), type, quality)
    )
  // JPEG to send (the gradient makes a PNG ~900 KB, a JPEG ~150 KB); PNG to
  // copy, the one image type the clipboard takes.
  const [jpeg, png] = await Promise.all([blob('image/jpeg', 0.9), blob('image/png')])
  return { jpeg, png }
}
