// "Share progress": the progress page as one phone-sized picture (1080×1920,
// a story or a full-screen photo in a chat), drawn on a canvas in the same
// dark style as a shared card. No AI: everything comes from the page's data.
// Written for someone who doesn't know the app: the strength tiers fold into
// three plain groups, shown once, as one ring.

import type { ProgressSnapshot } from '@/views/studyProgress/progressSnapshot'
import { ACCENT, FONT, SUBTEXT, TEXT, canvas2d, centered, fitSize, loadFonts, toBlobs } from './shareCover'

const W = 1080
const H = 1920
const CX = W / 2

// One family with the background's washes: what's known goes blue → violet.
const BLUE = '#7AA2F7'
const VIOLET = '#BB9AF7'
const HAIRLINE = 'rgba(255, 255, 255, 0.12)'

interface Group {
  label: string
  count: number
  /** A plain colour; the known group uses the gradient instead. */
  color?: string
}

// Good + mastered, weak + fair, never studied.
const groups = (s: ProgressSnapshot): Group[] => [
  { label: 'Know well', count: s.tiers.good + s.tiers.mastered },
  { label: 'Learning', count: s.tiers.weak + s.tiers.fair, color: 'rgba(187, 154, 247, 0.42)' },
  { label: 'Not started', count: s.tiers.new, color: 'rgba(255, 255, 255, 0.12)' }
]

const gradient = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1)
  g.addColorStop(0, BLUE)
  g.addColorStop(1, VIOLET)
  return g
}

function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  o: { size: number; weight: number; color: string | CanvasGradient; align?: CanvasTextAlign; baseline?: CanvasTextBaseline; spacing?: number }
) {
  ctx.font = `${o.weight} ${o.size}px ${FONT}`
  ctx.fillStyle = o.color
  ctx.direction = 'ltr'
  ctx.textAlign = o.align ?? 'center'
  ctx.textBaseline = o.baseline ?? 'top'
  ctx.letterSpacing = `${o.spacing ?? 0}px`
  ctx.fillText(s, x, y)
  ctx.letterSpacing = '0px'
}

const num = (n: number) => n.toLocaleString('en-US')

const vline = (ctx: CanvasRenderingContext2D, x: number, top: number, h: number) => {
  ctx.fillStyle = HAIRLINE
  ctx.fillRect(x - 1, top, 2, h)
}

/**
 * The three groups as one ring, clockwise from the top, with a small gap
 * between parts; the known part glows. The share known sits in the middle.
 */
function ring(ctx: CanvasRenderingContext2D, gs: Group[], total: number, top: number): number {
  const r = 250
  const line = 40
  const cy = top + r + line / 2
  const shown = gs.filter(g => g.count > 0)
  // Round caps reach past an arc's ends: leave room for them plus a gap.
  const pad = shown.length > 1 ? (line / 2 + 10) / r : 0

  ctx.lineWidth = line
  ctx.lineCap = 'round'
  let start = -Math.PI / 2
  for (const g of gs) {
    if (!g.count) continue
    const sweep = (g.count / total) * Math.PI * 2
    const a = start + pad
    const b = Math.max(a, start + sweep - pad) // a sliver still shows as a dot
    ctx.save()
    if (g.color) ctx.strokeStyle = g.color
    else {
      ctx.strokeStyle = gradient(ctx, CX - r, cy - r, CX + r, cy + r)
      ctx.shadowColor = 'rgba(122, 162, 247, 0.5)'
      ctx.shadowBlur = 40
    }
    ctx.beginPath()
    ctx.arc(CX, cy, r, a, shown.length > 1 ? b : a + Math.PI * 2)
    ctx.stroke()
    ctx.restore()
    start += sweep
  }

  const share = total ? Math.round((gs[0]!.count / total) * 100) : 0
  text(ctx, `${share}%`, CX, cy - 26, { size: 180, weight: 700, color: TEXT, baseline: 'middle' })
  text(ctx, 'known well', CX, cy + 84, { size: 42, weight: 500, color: SUBTEXT, baseline: 'middle' })
  return cy + r + line / 2
}

/** Numbers side by side, each over its label, split by thin lines. */
function columns(
  ctx: CanvasRenderingContext2D,
  items: { value: string; label: string; color?: string; known?: boolean }[],
  top: number,
  o: { width: number; size: number }
): number {
  const col = o.width / items.length
  const left = CX - o.width / 2
  const labelTop = top + o.size * 1.25
  items.forEach((it, i) => {
    const cx = left + col * i + col / 2
    text(ctx, it.value, cx, top, { size: o.size, weight: 700, color: TEXT })
    if (it.color || it.known) {
      // A dot in the group's colour before the label, the pair centred.
      ctx.font = `500 36px ${FONT}`
      const dot = 10
      const lw = ctx.measureText(it.label).width
      const lx = cx - (lw + dot * 2 + 14) / 2
      const ly = labelTop + 20
      ctx.fillStyle = it.known ? gradient(ctx, lx, ly, lx + dot * 2, ly) : it.color!
      ctx.beginPath()
      ctx.arc(lx + dot, ly, dot, 0, Math.PI * 2)
      ctx.fill()
      text(ctx, it.label, lx + dot * 2 + 14, ly, { size: 36, weight: 500, color: SUBTEXT, align: 'left', baseline: 'middle' })
    } else {
      text(ctx, it.label, cx, labelTop, { size: 36, weight: 500, color: SUBTEXT })
    }
    if (i) vline(ctx, left + col * i, top + 8, labelTop + 40 - top)
  })
  return labelTop + 44
}

export async function makeProgressImage(s: ProgressSnapshot, site?: string): Promise<{ jpeg: Blob; png: Blob }> {
  await loadFonts(s.heading)
  const { canvas, ctx } = canvas2d(W, H)
  const gs = groups(s)
  const total = gs.reduce((n, g) => n + g.count, 0)
  const bottom = site ? H - 170 : H - 110

  const draw = (from: number) => {
    text(ctx, s.date.toUpperCase(), CX, from, { size: 30, weight: 600, color: ACCENT, spacing: 6 })
    const size = fitSize(ctx, s.heading, 880, 1, 92, 52, 700)
    text(ctx, s.heading, CX, from + 64, { size, weight: 700, color: TEXT })
    let y = from + 64 + size * 1.2
    y = ring(ctx, gs, total, y + 110)
    y = columns(
      ctx,
      gs.map((g, i) => ({ value: num(g.count), label: g.label, color: g.color, known: i === 0 })),
      y + 110,
      { width: 912, size: 76 }
    )
    ctx.fillStyle = HAIRLINE
    ctx.fillRect(CX - 120, y + 80, 240, 2)
    return columns(
      ctx,
      [
        { value: num(s.revisions), label: s.revisions === 1 ? 'review' : 'reviews' },
        { value: num(s.lastWeek), label: 'this week' }
      ],
      y + 160,
      { width: 700, size: 76 }
    )
  }
  centered(ctx, W, H, 120, bottom, draw)

  if (site) text(ctx, site, CX, H - 110, { size: 30, weight: 500, color: SUBTEXT, spacing: 1 })
  return toBlobs(canvas)
}
