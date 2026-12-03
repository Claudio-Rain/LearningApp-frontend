// Turning a PlotSpec into function-plot options. Browser-only (function-plot
// and KaTeX); the pure spec/text handling lives in utils/plotSpec.ts.
//
// function-plot draws labels wherever it's told, so with a few named curves,
// points and guide lines they pile up. Every label here goes through a small
// placer instead: it tries a handful of positions and takes the first that
// stays inside the plot and clear of everything placed before it.

import { mathTextHtml, renderMath } from '@/utils/mathText'
import { EvalBuiltIn, type FunctionPlotAnnotation, type FunctionPlotDatum, type FunctionPlotOptions } from 'function-plot'
import {
  DEFAULT_X_DOMAIN,
  isSequence,
  normalizeExpression,
  plainLabel,
  type PlotArc,
  type PlotSpec,
  type PlotVector,
} from '@/utils/plotSpec'

// Constants the evaluator doesn't know by name. (Its scope only takes numbers,
// which is why ln/arcsin are rewritten in normalizeExpression instead.)
const SCOPE = { e: Math.E, pi: Math.PI }

// Curve colours are the theme's ink colours, the ones coloured text in a card
// uses, so a plot matches the page around it (soft pastels in dark mode, deep
// inks in light). The saturated Material set used before clashed with both.
// setPlotColors refills these arrays in place, so every importer sees the
// change; the values here are the light theme's, used until a theme is known.
export const COLORS = ['#1565C0', '#C62828', '#2E7D32', '#D84315', '#6A1B9A']
const INK_KEYS = ['inkBlue', 'inkRed', 'inkGreen', 'inkOrange', 'inkPurple'] as const

// Dark mode: the dark inks (Material 200 pastels) looked washed out as thin
// lines ("pasteles con depresión"). These are brighter, built around the
// dark theme's primary #7AA2F7 so they still belong to the page.
const DARK_COLORS = ['#7AA2F7', '#F7768E', '#9ECE6A', '#FF9E64', '#BB9AF7']

/** Take the curve and sign colours from a Vuetify theme's colours. */
export function setPlotColors(themeColors: Record<string, string | undefined>, dark = false) {
  const ink = dark ? DARK_COLORS : INK_KEYS.map(k => themeColors[k])
  if (ink.every(Boolean)) COLORS.splice(0, COLORS.length, ...(ink as string[]))
  SIGN.positive = dark ? DARK_COLORS[2]! : (themeColors.inkGreen ?? SIGN.positive)
  SIGN.negative = dark ? DARK_COLORS[1]! : (themeColors.inkRed ?? SIGN.negative)
}
const MARK_COLOR = '#90A4AE'

const SEQUENCE_X_DOMAIN: Range = [0, 10.5]

// function-plot's fixed cartesian margins around the drawing area.
const MARGIN = { left: 40, right: 20, top: 20, bottom: 20 }

type Fn = (x: number) => number
type Range = [number, number]

type Scope = Record<string, number>

/** f(v) for an expression in x, or in n for a sequence, with these constants. */
const evaluator = (fn: string, variable: 'x' | 'n', scope: Scope): Fn => {
  const meta = { fn, scope }
  return v => EvalBuiltIn(meta, 'fn', { [variable]: v }) as number
}

/** The constants plus each slider's value: `values` where set, else its start. */
export const scopeFor = (spec: PlotSpec, values: Scope = {}): Scope => ({
  ...SCOPE,
  ...Object.fromEntries((spec.params ?? []).map(p => [p.name, values[p.name] ?? p.value])),
})

/** The whole numbers a sequence is drawn at inside the visible x range. */
const integersIn = ([lo, hi]: Range): number[] => {
  const first = Math.ceil(lo)
  const count = Math.min(Math.floor(hi) - first + 1, 400)
  return Array.from({ length: Math.max(0, count) }, (_, i) => first + i)
}

/** Sampled values of every curve, for fitting the y range. */
const sampleValues = (fs: Fn[], sequence: boolean[], [lo, hi]: Range): number[] =>
  fs.flatMap((f, i) => {
    const xs = sequence[i] ? integersIn([lo, hi]) : Array.from({ length: 201 }, (_, k) => lo + ((hi - lo) * k) / 200)
    return xs.map(f).filter(Number.isFinite)
  })

/** Central-difference slope; the tangent needs f'(x) and nobody wants to type it. */
const slope = (f: Fn, x: number): number => {
  const h = 1e-5 * Math.max(1, Math.abs(x))
  return (f(x + h) - f(x - h)) / (2 * h)
}

/**
 * A y range that shows the curves well: the 5th–95th percentile of sampled
 * values (so an asymptote like 1/x doesn't flatten everything), widened to
 * include any marked point or horizontal line, padded 15%.
 */
const fitYDomain = (values: number[], extra: number[]): Range => {
  const ys = [...values].sort((a, b) => a - b)
  let bottom = Math.min(0, ...extra, ys.length ? ys[Math.floor(ys.length * 0.05)]! : -5)
  let top = Math.max(0, ...extra, ys.length ? ys[Math.ceil(ys.length * 0.95) - 1]! : 5)
  if (top - bottom < 1e-9) {
    bottom -= 1
    top += 1
  }
  const pad = (top - bottom) * 0.15
  return [bottom - pad, top + pad]
}

/**
 * Compile and try each expression before drawing: a typo should give a
 * message, not a half-drawn chart from an exception thrown mid-render.
 */
const findBadExpression = (sources: string[], fs: Fn[]): string => {
  for (let i = 0; i < fs.length; i++) {
    let ok = false
    try {
      ok = typeof fs[i]!(0.4321) === 'number'
    } catch {
      // The parser's own messages ("reading 'type'") don't help anyone.
    }
    if (!ok) return `“${sources[i]}” — check the syntax, e.g. sin(x) with parentheses, 3*x or 3x`
  }
  return ''
}

// --- label placement -----------------------------------------------------------

interface Box {
  x1: number
  y1: number
  x2: number
  y2: number
}

type Anchor = 'start' | 'end'

/** A candidate spot for a label, in pixels inside the drawing area (baseline). */
interface Spot {
  px: number
  py: number
  anchor: Anchor
}

export const FONT_PX = 14
// Rough advance for 14px semibold text; generous so near-misses don't touch.
export const textWidth = (text: string) => text.length * 8 + 4

const boxOf = ({ px, py, anchor }: Spot, text: string): Box => {
  const w = textWidth(text)
  const x1 = anchor === 'start' ? px : px - w
  return { x1, y1: py - FONT_PX, x2: x1 + w, y2: py + 4 }
}

const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2

class Placer {
  private taken: Box[] = []
  readonly w: number
  readonly h: number

  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    // The Reset view / Edit buttons float over the top-right corner.
    this.reserve({ x1: w - 120, y1: -MARGIN.top, x2: w + MARGIN.right, y2: 16 })
  }

  reserve(box: Box) {
    this.taken.push(box)
  }

  private fits(box: Box) {
    const inside = box.x1 >= 2 && box.x2 <= this.w - 2 && box.y1 >= 2 && box.y2 <= this.h - 2
    return inside && !this.taken.some(t => overlaps(t, box))
  }

  /** First spot that fits; with `force`, the first spot even if nothing fits. */
  place(text: string, spots: Spot[], force: boolean): Spot | null {
    const spot = spots.find(s => this.fits(boxOf(s, text))) ?? (force ? spots[0] : undefined)
    if (spot) this.reserve(boxOf(spot, text))
    return spot ?? null
  }
}

/** Pixel <-> data conversion for the drawing area. */
const scales = (x: Range, y: Range, w: number, h: number) => ({
  px: (v: number) => ((v - x[0]) / (x[1] - x[0])) * w,
  py: (v: number) => (1 - (v - y[0]) / (y[1] - y[0])) * h,
  vx: (p: number) => x[0] + (p / w) * (x[1] - x[0]),
  vy: (p: number) => y[0] + (1 - p / h) * (y[1] - y[0]),
})

type Scales = ReturnType<typeof scales>

const BASE = { graphType: 'polyline', sampler: 'builtIn' } as const

// function-plot's text datum, positioned from a placed spot. `fill` can be
// 'currentColor' (follows the theme); `color` must stay a real colour for d3.
const textDatum = (s: Scales, spot: Spot, text: string, color: string, fill = color) =>
  ({
    graphType: 'text',
    location: [s.vx(spot.px), s.vy(spot.py)],
    text,
    skipTip: true,
    color,
    attr: { fill, 'font-size': `${FONT_PX}px`, 'font-weight': '600', 'text-anchor': spot.anchor },
  }) as FunctionPlotDatum

// Points first: their labels are the most specific, so they get first pick.
const pointData = (spec: PlotSpec, s: Scales, placer: Placer, scope: Scope): FunctionPlotDatum[] => {
  const points = spec.points ?? []
  if (!points.length) return []
  for (const p of points) {
    const [px, py] = [s.px(p.x), s.py(p.y)]
    placer.reserve({ x1: px - 6, y1: py - 6, x2: px + 6, y2: py + 6 })
  }
  const labels = points.flatMap(p => {
    if (!p.label) return []
    const text = plainLabel(fillValues(p.label, scope))
    const [px, py] = [s.px(p.x), s.py(p.y)]
    const spot = placer.place(text, [
      { px: px + 8, py: py - 8, anchor: 'start' },
      { px: px - 8, py: py - 8, anchor: 'end' },
      { px: px + 8, py: py + 18, anchor: 'start' },
      { px: px - 8, py: py + 18, anchor: 'end' },
    ], true)
    return spot ? [textDatum(s, spot, text, MARK_COLOR)] : []
  })
  return [
    {
      fnType: 'points',
      graphType: 'scatter',
      points: points.map(p => [p.x, p.y]),
      color: MARK_COLOR,
      skipTip: true,
      attr: { r: '4.5', opacity: '1', fill: MARK_COLOR, class: 'fplot-point' },
    } as FunctionPlotDatum,
    ...labels,
  ]
}

// Guide-line labels run horizontally beside their line (the library's own
// annotation text is rotated and lands on top of everything else).
const lineLabelData = (spec: PlotSpec, s: Scales, placer: Placer): FunctionPlotDatum[] =>
  (spec.lines ?? []).flatMap(l => {
    if (!l.label) return []
    const text = plainLabel(l.label)
    const { w, h } = placer
    const spots: Spot[] =
      l.axis === 'y'
        ? [
            { px: 6, py: s.py(l.at) - 5, anchor: 'start' },
            { px: w - 6, py: s.py(l.at) - 5, anchor: 'end' },
            { px: 6, py: s.py(l.at) + 15, anchor: 'start' },
            { px: w - 6, py: s.py(l.at) + 15, anchor: 'end' },
          ]
        : [16, h - 8, h / 2, 34, h - 26].flatMap(py => [
            { px: s.px(l.at) + 5, py, anchor: 'start' as const },
            { px: s.px(l.at) - 5, py, anchor: 'end' as const },
          ])
    const spot = placer.place(text, spots, true)
    return spot ? [textDatum(s, spot, text, MARK_COLOR, 'currentColor')] : []
  })

// Curve names are not written inside the plot: wherever they go they end up
// on top of some curve, and the legend below already shows them, with real
// math. Only points and guide lines, which have no legend, get on-plot text.

/** A sequence as dots at whole n. */
const sequenceDatum = (f: Fn, xDomain: Range, color: string): FunctionPlotDatum =>
  ({
    fnType: 'points',
    graphType: 'scatter',
    points: integersIn(xDomain)
      .map(n => [n, f(n)])
      .filter(([, y]) => Number.isFinite(y)),
    color,
    skipTip: true,
    attr: { r: '4', opacity: '1', fill: color, class: 'fplot-point' },
  }) as FunctionPlotDatum

// --- vectors --------------------------------------------------------------------

/** A vector at the sliders' current values: from (ox, oy) to (tx, ty). */
interface Arrow {
  ox: number
  oy: number
  tx: number
  ty: number
  label: string
  dashed: boolean
}

/** Every expression a vector uses, in a fixed order (for the syntax check). */
const vectorSources = (vectors: PlotVector[]): string[] =>
  vectors.flatMap(v => [v.x, v.y, ...(v.fromX !== undefined && v.fromY !== undefined ? [v.fromX, v.fromY] : [])])

/** A vector component's value; components don't use x, so any x will do. */
export const valueOf = (expr: string, scope: Scope): number => evaluator(normalizeExpression(expr), 'x', scope)(0)

/** A live value as text: two decimals, and never "-0.00". */
const liveNumber = (v: number): string => {
  if (!Number.isFinite(v)) return '?'
  const s = v.toFixed(2)
  return /^-0\.00$/.test(s) ? '0.00' : s
}

/**
 * Each {=expression} in a title or label, replaced by its value at the
 * sliders' current positions: "a · b = {=6*cos(t*pi/180)}" reads
 * "a · b = 3.00" and changes as θ is dragged. ("{=" can't clash with LaTeX,
 * whose braces never open with "=".) With `colored`, for the title and
 * legend, "{=±expr}" is wrapped in \textcolor: green above zero, red below.
 */
export const fillValues = (text: string, scope: Scope, colored = false): string =>
  text.replace(/\{=(±?)([^{}]+)\}/g, (_, signed: string, expr: string) => {
    let v: number
    try {
      v = valueOf(expr, scope)
    } catch {
      return '?'
    }
    const n = liveNumber(v)
    // {=±expr} inside $…$ is coloured by its sign: the sign is often the point.
    if (!signed || !colored || n === '?') return n
    return `\\textcolor{${signColor(v)}}{${n}}`
  })

// Follow the theme too (setPlotColors).
const SIGN = { positive: '#2E7D32', negative: '#C62828' }
const ZERO_COLOR = '#90A4AE'

const signColor = (v: number) => (Math.abs(v) < 0.005 ? ZERO_COLOR : v > 0 ? SIGN.positive : SIGN.negative)

const arrowsAt = (vectors: PlotVector[], scope: Scope): Arrow[] =>
  vectors.map(v => {
    const from = v.fromX !== undefined && v.fromY !== undefined
    const ox = from ? valueOf(v.fromX!, scope) : 0
    const oy = from ? valueOf(v.fromY!, scope) : 0
    return {
      ox,
      oy,
      tx: ox + valueOf(v.x, scope),
      ty: oy + valueOf(v.y, scope),
      label: fillValues(v.label ?? '', scope),
      dashed: !!v.dashed,
    }
  })

/**
 * Ranges around the arrows (and the origin and marked points) with the same
 * units per pixel on both axes, so angles and lengths look right: a vector
 * plot with stretched axes would show perpendicular vectors at 70°.
 */
const equalScaleDomains = (xs: number[], ys: number[], w: number, h: number): [Range, Range] => {
  let [x0, x1] = [Math.min(...xs), Math.max(...xs)]
  let [y0, y1] = [Math.min(...ys), Math.max(...ys)]
  const pad = Math.max(x1 - x0, y1 - y0, 1) * 0.15
  ;[x0, x1, y0, y1] = [x0 - pad, x1 + pad, y0 - pad, y1 + pad]
  const unit = Math.max((x1 - x0) / w, (y1 - y0) / h)
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2]
  return [
    [cx - (unit * w) / 2, cx + (unit * w) / 2],
    [cy - (unit * h) / 2, cy + (unit * h) / 2],
  ]
}

// The arrowhead is drawn here rather than with function-plot's vector marker,
// which is one fixed grey for every arrow; this one takes the arrow's colour.
const HEAD_PX = 11
const HEAD_ANGLE = Math.PI / 7

/** Each arrow as a shaft and a two-stroke head in its colour, plus its label by the tip. */
const arrowData = (arrows: Arrow[], s: Scales, placer: Placer, firstColor: number): FunctionPlotDatum[] =>
  arrows.flatMap((a, i) => {
    const color = COLORS[(firstColor + i) % COLORS.length]!
    const line = (points: number[][], extra: Record<string, string> = {}): FunctionPlotDatum =>
      ({
        fnType: 'points',
        graphType: 'polyline',
        points,
        color,
        skipTip: true,
        attr: { 'stroke-width': '2.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra },
      }) as FunctionPlotDatum
    const [p0x, p0y, p1x, p1y] = [s.px(a.ox), s.py(a.oy), s.px(a.tx), s.py(a.ty)]
    const length = Math.hypot(p1x - p0x, p1y - p0y)
    if (!(length >= 1)) return [] // a zero (or undefined) vector has nothing to draw

    const [ux, uy] = [(p1x - p0x) / length, (p1y - p0y) / length]
    const head = Math.min(HEAD_PX, length * 0.45)
    const wing = (sign: 1 | -1) => {
      const [c, sn] = [Math.cos(HEAD_ANGLE), sign * Math.sin(HEAD_ANGLE)]
      return [s.vx(p1x - head * (ux * c - uy * sn)), s.vy(p1y - head * (ux * sn + uy * c))]
    }
    // A segment is a helper line: thinner, dashed, no head.
    const data = a.dashed
      ? [line([[a.ox, a.oy], [a.tx, a.ty]], { 'stroke-width': '1.75', 'stroke-dasharray': '6 4', 'stroke-linecap': 'butt' })]
      : [line([[a.ox, a.oy], [a.tx, a.ty]]), line([wing(1), [a.tx, a.ty], wing(-1)])]

    placer.reserve({ x1: p1x - 6, y1: p1y - 6, x2: p1x + 6, y2: p1y + 6 })
    if (a.label) {
      const text = plainLabel(a.label)
      const anchor = ux >= 0 ? 'start' : 'end'
      const [bx, by] = [p1x + ux * 9, p1y + uy * 9]
      const spot = placer.place(text, [
        { px: bx, py: by + (uy > 0 ? 14 : -2), anchor },
        { px: bx - uy * 12, py: by + ux * 12 + 5, anchor },
        { px: bx + uy * 12, py: by - ux * 12 + 5, anchor },
        { px: (p0x + p1x) / 2 + 6, py: (p0y + p1y) / 2 - 6, anchor: 'start' },
      ], true)
      if (spot) data.push(textDatum(s, spot, text, color))
    }
    return data
  })

/**
 * Mark every arrow's shaft as taken before any label is placed, so a label
 * ("shadow") never sits on top of another arrow running underneath it.
 */
const reserveShafts = (arrows: Arrow[], s: Scales, placer: Placer) => {
  for (const a of arrows) {
    const [p0x, p0y, p1x, p1y] = [s.px(a.ox), s.py(a.oy), s.px(a.tx), s.py(a.ty)]
    const steps = Math.ceil(Math.hypot(p1x - p0x, p1y - p0y) / 6)
    if (!Number.isFinite(steps)) continue
    for (let k = 0; k <= steps; k++) {
      const [x, y] = [p0x + ((p1x - p0x) * k) / steps, p0y + ((p1y - p0y) * k) / steps]
      placer.reserve({ x1: x - 2, y1: y - 2, x2: x + 2, y2: y + 2 })
    }
  }
}

// --- angle marks ------------------------------------------------------------------

/** Pixels from the corner to an angle's arc, and from the arc to its name. */
export const ARC_PX = 30
const ARC_LABEL_GAP = 12

/** How far the corner square reaches, as a share of the arc's radius. */
export const RIGHT_ANGLE_SIDE = 0.55

/** Whether an arc spans a right angle (within a quarter of a degree). */
export const isRightAngle = (a0: number, a1: number) => Math.abs(Math.abs(a1 - a0) - Math.PI / 2) < Math.PI / 720

/** The angles an arc spans at the sliders' values, or null when it can't be drawn. */
export const arcAngles = (arc: PlotArc, scope: Scope): [number, number] | null => {
  try {
    const [a0, a1] = [valueOf(arc.from, scope), valueOf(arc.to, scope)]
    return Number.isFinite(a0) && Number.isFinite(a1) && Math.abs(a1 - a0) > 1e-6 ? [a0, a1] : null
  } catch {
    return null
  }
}

/** Each arc as a thin polyline around its corner, its name just outside the middle. */
const arcData = (spec: PlotSpec, s: Scales, placer: Placer, scope: Scope): FunctionPlotDatum[] =>
  (spec.arcs ?? []).flatMap(arc => {
    const angles = arcAngles(arc, scope)
    if (!angles) return []
    const [a0, a1] = angles
    const [cx, cy] = [s.px(arc.atX ?? 0), s.py(arc.atY ?? 0)]
    const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * 20))
    // Screen y grows downwards, so the angle turns the other way in pixels.
    const at = (a: number, r: number) => [s.vx(cx + r * Math.cos(a)), s.vy(cy - r * Math.sin(a))]
    // A right angle gets the textbook square instead of an arc.
    const square = ARC_PX * RIGHT_ANGLE_SIDE
    const points = isRightAngle(a0, a1)
      ? [at(a0, square), [s.vx(cx + square * (Math.cos(a0) + Math.cos(a1))), s.vy(cy - square * (Math.sin(a0) + Math.sin(a1)))], at(a1, square)]
      : Array.from({ length: steps + 1 }, (_, k) => at(a0 + ((a1 - a0) * k) / steps, ARC_PX))
    const data: FunctionPlotDatum[] = [
      {
        fnType: 'points',
        graphType: 'polyline',
        points,
        color: MARK_COLOR,
        skipTip: true,
        attr: { 'stroke-width': '1.75' },
      } as FunctionPlotDatum,
    ]
    if (arc.label) {
      const mid = (a0 + a1) / 2
      const text = plainLabel(fillValues(arc.label, scope))
      // Left of the corner the name grows leftwards, so it never covers the arc.
      const spot = (r: number): Spot => ({
        px: cx + r * Math.cos(mid),
        py: cy - r * Math.sin(mid) + 5,
        anchor: Math.cos(mid) >= -0.2 ? 'start' : 'end',
      })
      const placed = placer.place(text, [spot(ARC_PX + ARC_LABEL_GAP - 6), spot(ARC_PX + ARC_LABEL_GAP + 6), spot(ARC_PX - 16)], true)
      if (placed) data.push(textDatum(s, placed, text, MARK_COLOR, 'currentColor'))
    }
    return data
  })

const lineAnnotations = (spec: PlotSpec): FunctionPlotAnnotation[] => [
  ...(spec.area ? [{ x: spec.area[0] }, { x: spec.area[1] }] : []),
  ...(spec.lines ?? []).map(l => (l.axis === 'x' ? { x: l.at } : { y: l.at })),
]

/**
 * The x and y ranges to draw. Fitted at the sliders' starting values, so
 * dragging one moves the curve over still axes instead of rescaling the
 * whole plot under it. A plot of only vectors, with no ranges given, gets
 * equal units on both axes.
 */
const SWEEP_SAMPLES = 12

/**
 * The arrows at the sliders' starting values and as each slider sweeps its
 * range (the others at their start), so the frame has room for wherever a
 * slider can take an arrow: b swinging to 180° stays in sight.
 */
// One sweep per spec: it never changes while a slider moves, and redoing it
// on every frame was most of the work of a redraw.
const sweptCache = new WeakMap<PlotSpec, Arrow[]>()

const sweptArrows = (spec: PlotSpec): Arrow[] => {
  const cached = sweptCache.get(spec)
  if (cached) return cached
  const swept = sweepArrows(spec)
  sweptCache.set(spec, swept)
  return swept
}

const sweepArrows = (spec: PlotSpec): Arrow[] => {
  const vectors = spec.vectors ?? []
  const at = (values: Scope) => {
    try {
      return arrowsAt(vectors, scopeFor(spec, values)).filter(a => [a.ox, a.oy, a.tx, a.ty].every(Number.isFinite))
    } catch {
      return []
    }
  }
  return [
    ...at({}),
    ...(spec.params ?? []).flatMap(p =>
      Array.from({ length: SWEEP_SAMPLES + 1 }, (_, k) => at({ [p.name]: p.min + ((p.max - p.min) * k) / SWEEP_SAMPLES })).flat()
    ),
  ]
}

const plotDomains = (spec: PlotSpec, fns: string[], sequence: boolean[], w: number, h: number): [Range, Range] => {
  const startArrows = arrowsAt(spec.vectors ?? [], scopeFor(spec))
  if (startArrows.length && !fns.length && !spec.xDomain && !spec.yDomain) {
    const marks = spec.points ?? []
    const reach = sweptArrows(spec)
    return equalScaleDomains(
      [0, ...reach.flatMap(a => [a.ox, a.tx]), ...marks.map(p => p.x)],
      [0, ...reach.flatMap(a => [a.oy, a.ty]), ...marks.map(p => p.y)],
      w,
      h
    )
  }
  // Sequences usually start at n = 1; -5..5 would waste half the plot.
  const xDomain = spec.xDomain ?? (fns.length && sequence.every(Boolean) ? SEQUENCE_X_DOMAIN : DEFAULT_X_DOMAIN)
  const extraY = [
    ...(spec.points ?? []).map(p => p.y),
    ...(spec.lines ?? []).filter(l => l.axis === 'y').map(l => l.at),
    ...startArrows.flatMap(a => [a.oy, a.ty]),
  ]
  const startFs = fns.map((fn, i) => evaluator(fn, sequence[i] ? 'n' : 'x', scopeFor(spec)))
  return [xDomain, spec.yDomain ?? fitYDomain(sampleValues(startFs, sequence, xDomain), extraY)]
}

export type PlotBuild =
  | { error: string }
  | { options: Omit<FunctionPlotOptions, 'target' | 'width' | 'height'> }

/**
 * Everything function-plot needs for a plot of this outer size, except the
 * target. `values` are the sliders' current positions (missing = their start).
 */
export const buildPlot = (spec: PlotSpec, width: number, height: number, values: Scope = {}): PlotBuild => {
  const fns = spec.functions.map(normalizeExpression)
  const sequence = spec.functions.map(isSequence)
  const variable = (i: number) => (sequence[i] ? 'n' : 'x')
  const scope = scopeFor(spec, values)
  const fs = fns.map((fn, i) => evaluator(fn, variable(i), scope))
  const vectors = spec.vectors ?? []
  const components = vectorSources(vectors)
  const error =
    findBadExpression(spec.functions, fs) ||
    findBadExpression(components, components.map(c => evaluator(normalizeExpression(c), 'x', scope)))
  if (error) return { error }

  const w = width - MARGIN.left - MARGIN.right
  const h = height - MARGIN.top - MARGIN.bottom

  const [xDomain, yDomain] = plotDomains(spec, fns, sequence, w, h)
  const base = { ...BASE, scope }

  const s = scales(xDomain, yDomain, w, h)
  const placer = new Placer(w, h)

  const data: FunctionPlotDatum[] = fns.map((fn, i) => {
    const color = COLORS[i % COLORS.length]!
    if (sequence[i]) return sequenceDatum(fs[i]!, xDomain, color)
    const label = plainLabel(spec.labels?.[i] ?? '')
    // `title` prefixes the pointer readout with the curve's name.
    return { ...base, fn, color, ...(label && { title: label }) } as FunctionPlotDatum
  })
  // Tangent and area only make sense on a continuous first function.
  const continuousFirst = fns.length > 0 && !sequence[0]
  if (spec.area && continuousFirst) {
    data.push({ ...base, fn: fns[0], closed: true, range: spec.area, skipTip: true, color: COLORS[0] })
  }
  if (spec.tangent && continuousFirst) {
    // Start inside the shaded area if there is one, else a bit right of centre.
    const x0 = spec.area
      ? (spec.area[0] + spec.area[1]) / 2
      : (xDomain[0] + xDomain[1]) / 2 + (xDomain[1] - xDomain[0]) / 8
    const f0 = fs[0]!
    data[0]!.derivative = { fn: scope => slope(f0, Number(scope.x)), x0, updateOnMouseMove: true }
  }

  const arrows = arrowsAt(vectors, scope)
  reserveShafts(arrows, s, placer)
  data.push(
    ...pointData(spec, s, placer, scope),
    ...arrowData(arrows, s, placer, fns.length),
    ...arcData(spec, s, placer, scope),
    ...lineLabelData(spec, s, placer)
  )

  return {
    options: {
      grid: true,
      xAxis: { domain: [...xDomain] },
      yAxis: { domain: [...yDomain] },
      tip: { xLine: true, yLine: true },
      annotations: lineAnnotations(spec),
      data,
    },
  }
}

// --- rich labels (title and legend) ---------------------------------------------

const MATH_WORDS = new Set(['sin', 'cos', 'tan', 'sqrt', 'log', 'ln', 'exp', 'abs', 'pi', 'sinh', 'cosh', 'tanh', 'asin', 'acos', 'atan'])

/**
 * Whether a label without $...$ is really a formula ("y = x^(3/2)") rather
 * than prose ("chord, length ≈ 8.94"): math symbols, and no word longer than
 * two letters that isn't a function name.
 */
const looksLikeMath = (text: string) =>
  /[=^_²³√]/.test(text) && (text.match(/[a-zA-Z]{3,}/g) ?? []).every(w => MATH_WORDS.has(w))

/** Expression syntax ("x^(3/2)", "sqrt(x)") to LaTeX ("x^{3/2}", "\sqrt{x}"). */
const expressionToLatex = (text: string) =>
  text
    .replace(/\^\(([^()]*)\)/g, '^{$1}')
    .replace(/sqrt\(([^()]*)\)/g, '\\sqrt{$1}')
    .replace(/\b(sinh|cosh|tanh|sin|cos|tan|log|ln|exp)\b/g, '\\$1')
    .replace(/\bpi\b/g, '\\pi')
    .replace(/\*/g, ' \\cdot ')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')

/**
 * Label or title text as safe HTML: $...$ parts rendered with KaTeX, the rest
 * escaped — and a bare formula with no $ at all rendered as math too.
 */
export const richTextHtml = (text: string): string =>
  !text.includes('$') && looksLikeMath(text) ? renderMath(expressionToLatex(text)) : mathTextHtml(text)
