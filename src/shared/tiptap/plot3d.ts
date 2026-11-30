// 3D vector plots: a PlotSpec with z components, faces or a camera angle
// (see is3D in utils/plotSpec.ts), turned into flat SVG shapes.
//
// function-plot only does 2D, and a cross product drawn "out of the screen
// (⊙)" teaches nothing. This is a small orthographic renderer instead: axes,
// a grid on the xy-plane, arrows, shaded faces, points and labels, seen from
// a camera at (azimuth, elevation) that the reader rotates by dragging.
// Nothing here touches the DOM; FunctionPlotNode.vue draws the shapes.
//
// Depth cues matter more than realism here: dashed drop lines from each tip
// down to the xy-plane show where an arrow really is, an arrow pointing
// straight at the camera becomes ⊙ (or ⊗ away from it), and things are
// painted far to near.

import { plainLabel, type PlotArc, type PlotSpec } from '@/utils/plotSpec'
import {
  ARC_PX,
  COLORS,
  FONT_PX,
  RIGHT_ANGLE_SIDE,
  arcAngles,
  isRightAngle,
  fillValues,
  scopeFor,
  textWidth,
  valueOf
} from './plotDraw'

export type Vec3 = [number, number, number]

/** Camera angles in degrees. */
export interface View {
  azimuth: number
  elevation: number
}

// x comes toward the reader on the left, y goes right, z up: the textbook look.
export const DEFAULT_VIEW: View = { azimuth: 35, elevation: 20 }

// One colour for every face: the sides of a box should read as one box.
const FACE_COLOR = '#FFB300'
const POINT_COLOR = '#90A4AE'
const ARC_COLOR = '#B0BEC5'

export type Shape =
  | {
      kind: 'line'
      x1: number
      y1: number
      x2: number
      y2: number
      color: string
      width: number
      dash?: string
      opacity: number
    }
  | { kind: 'polygon'; points: string; color: string; opacity: number; stroke: number }
  | {
      kind: 'circle'
      cx: number
      cy: number
      r: number
      color: string
      fill: boolean
      opacity: number
    }
  | {
      kind: 'text'
      x: number
      y: number
      text: string
      color: string
      anchor: 'start' | 'middle' | 'end'
      size: number
      weight: number
      opacity: number
    }

export type Scene = { error: string } | { shapes: Shape[] }

// --- vector maths -------------------------------------------------------------

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = (a: Vec3) => Math.hypot(...a)

/** The camera's frame: screen right, screen up, and toward the viewer. */
export const cameraAxes = ({ azimuth, elevation }: View) => {
  const [az, el] = [(azimuth * Math.PI) / 180, (elevation * Math.PI) / 180]
  const [sa, ca, se, ce] = [Math.sin(az), Math.cos(az), Math.sin(el), Math.cos(el)]
  return {
    right: [-sa, ca, 0] as Vec3,
    up: [-se * ca, -se * sa, ce] as Vec3,
    toward: [ce * ca, ce * sa, se] as Vec3
  }
}

/** A round step (1, 2 or 5 × 10^k) near `raw`. */
export const niceStep = (raw: number): number => {
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map((k) => k * magnitude).find((s) => s >= raw * 0.999) ?? raw
}

const fmt = (n: number) => String(Math.round(n * 1e6) / 1e6)

// --- the scene's contents, at the sliders' values ------------------------------------

interface Arrow3 {
  from: Vec3
  to: Vec3
  label: string
  color: string
  /** A helper line: dashed, no head, no drop line. */
  dashed: boolean
}

interface Content {
  arrows: Arrow3[]
  points: { at: Vec3; label: string }[]
  polygons: { corners: Vec3[]; label: string; color: string }[]
}

type Scope = Record<string, number>

const contentOf = (spec: PlotSpec, scope: Scope): Content | { error: string } => {
  const arrows: Arrow3[] = []
  for (const [i, v] of (spec.vectors ?? []).entries()) {
    const value = (expr: string | undefined) => (expr === undefined ? 0 : valueOf(expr, scope))
    let from: Vec3, d: Vec3
    try {
      from = [value(v.fromX), value(v.fromY), value(v.fromZ)]
      d = [value(v.x), value(v.y), value(v.z)]
    } catch {
      return { error: `“vector: ${v.x}, ${v.y}${v.z ? `, ${v.z}` : ''}” — check the syntax` }
    }
    if (![...from, ...d].every(Number.isFinite))
      return { error: `“vector: ${v.x}, ${v.y}” — not a number` }
    arrows.push({
      from,
      to: add(from, d),
      label: fillValues(v.label ?? '', scope),
      color: COLORS[i % COLORS.length]!,
      dashed: !!v.dashed
    })
  }
  return {
    arrows,
    points: (spec.points ?? []).map((p) => ({
      at: [p.x, p.y, p.z ?? 0] as Vec3,
      label: fillValues(p.label ?? '', scope)
    })),
    polygons: (spec.polygons ?? []).map((p) => ({
      corners: p.points,
      label: fillValues(p.label ?? '', scope),
      color: FACE_COLOR
    }))
  }
}

/** Every position the content reaches, plus the origin. */
const contentPoints = (c: Content): Vec3[] => [
  [0, 0, 0],
  ...c.arrows.flatMap((a) => [a.from, a.to]),
  ...c.points.map((p) => p.at),
  ...c.polygons.flatMap((p) => p.corners)
]

const SLIDER_SAMPLES = 12

/**
 * Every position the content reaches at the starting values and as each
 * slider sweeps its range (the others at their start), so the frame and
 * axes have room for wherever a slider can take an arrow.
 */
// Cached per spec: the sweep never changes while a slider moves or the view turns.
const reachCache = new WeakMap<PlotSpec, Vec3[] | null>()

const reachablePoints = (spec: PlotSpec): Vec3[] | null => {
  if (reachCache.has(spec)) return reachCache.get(spec)!
  const reach = sweepPoints(spec)
  reachCache.set(spec, reach)
  return reach
}

const sweepPoints = (spec: PlotSpec): Vec3[] | null => {
  const start = contentOf(spec, scopeFor(spec))
  if ('error' in start) return null
  const swept = (spec.params ?? []).flatMap((p) =>
    Array.from({ length: SLIDER_SAMPLES + 1 }, (_, k) => {
      const c = contentOf(
        spec,
        scopeFor(spec, { [p.name]: p.min + ((p.max - p.min) * k) / SLIDER_SAMPLES })
      )
      return 'error' in c ? [] : contentPoints(c)
    }).flat()
  )
  return [...contentPoints(start), ...swept]
}

// --- framing ---------------------------------------------------------------------

interface Extent {
  /** Grid spacing and tick step. */
  step: number
  /** Where each axis starts (≤ 0) and ends (≥ 0). */
  axisLo: Vec3
  axisHi: Vec3
  /** The grid's x and y bounds on the floor. */
  grid: { x0: number; x1: number; y0: number; y1: number }
}

/**
 * Axes and grid sized to the content, not to a cube around the origin:
 * vectors that all live in one octant shouldn't share the picture with
 * three empty quadrants of floor.
 */
const extentOf = (pts: Vec3[]): Extent => {
  const reach = Math.max(1, ...pts.flatMap((p) => p.map(Math.abs)))
  const step = niceStep(reach / 4)
  const lo = [0, 1, 2].map((k) => Math.min(0, ...pts.map((p) => p[k]!)))
  const hi = [0, 1, 2].map((k) => Math.max(0, ...pts.map((p) => p[k]!)))
  const axisHi = hi.map((h) => Math.max(h * 1.15 + step * 0.4, step * 1.5)) as Vec3
  const axisLo = lo.map((l) => (l < 0 ? l * 1.15 - step * 0.4 : -step * 0.6)) as Vec3
  const floor = (v: number) => Math.floor(v / step - 0.5) * step
  const ceil = (v: number) => Math.ceil(v / step + 0.5) * step
  return {
    step,
    axisLo,
    axisHi,
    grid: { x0: floor(lo[0]!), x1: ceil(hi[0]!), y0: floor(lo[1]!), y1: ceil(hi[1]!) }
  }
}

export interface Frame {
  /** The point the camera turns around: the middle of the content. */
  target: Vec3
  /** Pixels per unit. */
  scale: number
}

const PAD = 28

/**
 * Centre and scale that fit the content, axes and grid at the starting view.
 * Fitted once, at the start: while the reader turns the plot it keeps its
 * size, instead of breathing in and out with every drag.
 */
export const fitFrame = (spec: PlotSpec, width: number, height: number, view: View): Frame => {
  const pts = reachablePoints(spec)
  if (!pts) return { target: [0, 0, 0], scale: 40 }
  const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]!)))
  const hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k]!)))
  const target = [0, 1, 2].map((k) => (lo[k]! + hi[k]!) / 2) as Vec3
  const { axisLo, axisHi, grid } = extentOf(pts)
  const frameworks: Vec3[] = [
    [axisHi[0], 0, 0],
    [0, axisHi[1], 0],
    [0, 0, axisHi[2]],
    [axisLo[0], 0, 0],
    [0, axisLo[1], 0],
    [0, 0, axisLo[2]],
    [grid.x0, grid.y0, 0],
    [grid.x0, grid.y1, 0],
    [grid.x1, grid.y0, 0],
    [grid.x1, grid.y1, 0]
  ]
  const { right, up } = cameraAxes(view)
  const all = [...pts, ...frameworks].map((p) => sub(p, target))
  const xs = all.map((p) => dot(p, right))
  const ys = all.map((p) => dot(p, up))
  // Symmetric about the target, which sits in the middle of the frame.
  const halfW = Math.max(...xs.map(Math.abs), 1e-9)
  const halfH = Math.max(...ys.map(Math.abs), 1e-9)
  const scale = Math.min((width / 2 - PAD) / halfW, (height / 2 - PAD) / halfH)
  return { target, scale: Math.max(scale, 1) }
}

// --- drawing ---------------------------------------------------------------------

const HEAD_PX = 12
const HEAD_HALF = 5

interface LabelBox {
  x1: number
  y1: number
  x2: number
  y2: number
}

const overlaps = (a: LabelBox, b: LabelBox) =>
  a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2

type Anchor = 'start' | 'middle' | 'end'

interface Spot {
  x: number
  y: number
  anchor: Anchor
}

interface Projected {
  x: number
  y: number
  depth: number
}

/**
 * Collects the shapes of one scene: projects 3D positions to the box, and
 * places labels at the first candidate spot that stays inside and clear of
 * the labels placed before it. Labels are kept apart and painted last.
 */
class Painter {
  readonly shapes: Shape[] = []
  readonly labels: Shape[] = []
  private taken: LabelBox[] = []
  private readonly axes: ReturnType<typeof cameraAxes>
  readonly width: number
  readonly height: number
  private readonly frame: Frame

  constructor(width: number, height: number, view: View, frame: Frame) {
    this.width = width
    this.height = height
    this.frame = frame
    this.axes = cameraAxes(view)
    // The view buttons (Top, Front, Side, Edit…) float over the top-right corner.
    this.taken.push({ x1: width - 240, y1: -10, x2: width + 10, y2: 38 })
  }

  project(p: Vec3): Projected {
    const q = sub(p, this.frame.target)
    const { right, up, toward } = this.axes
    return {
      x: this.width / 2 + this.frame.scale * dot(q, right),
      y: this.height / 2 - this.frame.scale * dot(q, up),
      depth: dot(q, toward)
    }
  }

  line(a: Vec3, b: Vec3, color: string, width: number, opacity: number, dash?: string) {
    const [p, q] = [this.project(a), this.project(b)]
    this.flatLine(p, q, color, width, opacity, dash)
  }

  flatLine(
    p: { x: number; y: number },
    q: { x: number; y: number },
    color: string,
    width: number,
    opacity = 1,
    dash?: string
  ) {
    this.shapes.push({
      kind: 'line',
      x1: p.x,
      y1: p.y,
      x2: q.x,
      y2: q.y,
      color,
      width,
      opacity,
      ...(dash && { dash })
    })
  }

  circle(at: { x: number; y: number }, r: number, color: string, fill: boolean, opacity = 1) {
    this.shapes.push({ kind: 'circle', cx: at.x, cy: at.y, r, color, fill, opacity })
  }

  polygon(points: { x: number; y: number }[], color: string, opacity: number, stroke: number) {
    this.shapes.push({
      kind: 'polygon',
      points: points.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' '),
      color,
      opacity,
      stroke
    })
  }

  text(spot: Spot, text: string, color: string, size = FONT_PX, weight = 600, opacity = 1) {
    this.labels.push({
      kind: 'text',
      x: spot.x,
      y: spot.y,
      text,
      color,
      anchor: spot.anchor,
      size,
      weight,
      opacity
    })
  }

  /** A label at the first spot that fits, else the first spot. */
  place(text: string, spots: Spot[], color: string, size = FONT_PX, opacity = 1) {
    const boxOf = (s: Spot): LabelBox => {
      const w = textWidth(text) * (size / FONT_PX)
      const x1 = s.anchor === 'start' ? s.x : s.anchor === 'end' ? s.x - w : s.x - w / 2
      return { x1, y1: s.y - size, x2: x1 + w, y2: s.y + 4 }
    }
    const fits = (b: LabelBox) =>
      b.x1 >= 2 &&
      b.x2 <= this.width - 2 &&
      b.y1 >= 2 &&
      b.y2 <= this.height - 2 &&
      !this.taken.some((t) => overlaps(t, b))
    const spot = spots.find((s) => fits(boxOf(s))) ?? spots[0]!
    this.taken.push(boxOf(spot))
    this.text(spot, text, color, size, 600, opacity)
  }
}

/** The grid on the xy-plane: the floor everything stands on. */
const drawGrid = (pt: Painter, { step, grid }: Extent) => {
  const { x0, x1, y0, y1 } = grid
  for (let i = Math.round(x0 / step); i <= Math.round(x1 / step); i++) {
    if (i !== 0) pt.line([i * step, y0, 0], [i * step, y1, 0], 'currentColor', 1, 0.1)
  }
  for (let i = Math.round(y0 / step); i <= Math.round(y1 / step); i++) {
    if (i !== 0) pt.line([x0, i * step, 0], [x1, i * step, 0], 'currentColor', 1, 0.1)
  }
}

const AXES: [Vec3, string][] = [
  [[1, 0, 0], 'x'],
  [[0, 1, 0], 'y'],
  [[0, 0, 1], 'z']
]

/** Axes: the positive half solid and named, the negative half dashed, with faint tick numbers. */
const drawAxes = (pt: Painter, { step, axisLo, axisHi }: Extent) => {
  const o = pt.project([0, 0, 0])
  for (const [k, [dir, name]] of AXES.entries()) {
    const along = (v: number) => dir.map((c) => c * v) as Vec3
    pt.line(along(axisLo[k]!), [0, 0, 0], 'currentColor', 1, 0.3, '3 3')
    pt.line([0, 0, 0], along(axisHi[k]!), 'currentColor', 1.25, 0.55)
    const e = pt.project(along(axisHi[k]!))
    const len = Math.hypot(e.x - o.x, e.y - o.y)
    const [ux, uy] = len > 1 ? [(e.x - o.x) / len, (e.y - o.y) / len] : [0, -1]
    pt.place(
      name,
      [{ x: e.x + ux * 10, y: e.y + uy * 10 + 5, anchor: 'middle' }],
      'currentColor',
      15,
      0.8
    )
    // An axis seen end-on has no room for numbers.
    if (len / (axisHi[k]! / step) < 18) continue
    const first = Math.ceil(axisLo[k]! / step + 0.3)
    const last = Math.floor(axisHi[k]! / step - 0.3)
    for (let i = first; i <= last; i++) {
      if (i === 0) continue
      const t = pt.project(along(i * step))
      pt.text(
        { x: t.x - uy * 10, y: t.y + ux * 10 + 4, anchor: 'middle' },
        fmt(i * step),
        'currentColor',
        11,
        400,
        0.55
      )
    }
  }
}

/** A dashed line from a position off the floor straight down to it. */
const drawDrop = (pt: Painter, p: Vec3, color: string) => {
  if (Math.abs(p[2]) < 1e-9) return
  pt.line(p, [p[0], p[1], 0], color, 1, 0.45, '4 3')
  pt.circle(pt.project([p[0], p[1], 0]), 2, color, true, 0.5)
}

/** ⊙ for an arrow pointing at the camera, ⊗ for one pointing away. */
const drawEndOn = (pt: Painter, tip: Projected, towardViewer: boolean, color: string) => {
  pt.circle(tip, 7, color, false)
  if (towardViewer) {
    pt.circle(tip, 2.2, color, true)
    return
  }
  const d = 4.5
  pt.flatLine({ x: tip.x - d, y: tip.y - d }, { x: tip.x + d, y: tip.y + d }, color, 2)
  pt.flatLine({ x: tip.x - d, y: tip.y + d }, { x: tip.x + d, y: tip.y - d }, color, 2)
}

/** Shaft and filled head; returns the arrow's direction on screen (straight up when end-on). */
const drawArrowBody = (
  pt: Painter,
  p0: Projected,
  p1: Projected,
  color: string
): [number, number] => {
  const len = Math.hypot(p1.x - p0.x, p1.y - p0.y)
  if (len < 6) {
    drawEndOn(pt, p1, p1.depth > p0.depth, color)
    return [0, -1]
  }
  const [ux, uy] = [(p1.x - p0.x) / len, (p1.y - p0.y) / len]
  const head = Math.min(HEAD_PX, len * 0.45)
  const base = { x: p1.x - ux * head, y: p1.y - uy * head }
  pt.flatLine(p0, base, color, 2.5)
  const half = Math.min(HEAD_HALF, head * 0.5)
  const wing = (s: number) => ({ x: base.x - uy * half * s, y: base.y + ux * half * s })
  pt.polygon([p1, wing(1), wing(-1)], color, 1, 0)
  return [ux, uy]
}

const drawArrow = (pt: Painter, a: Arrow3) => {
  if (norm(sub(a.to, a.from)) < 1e-12) return
  const [p0, p1] = [pt.project(a.from), pt.project(a.to)]
  let [ux, uy] = [0, -1]
  if (a.dashed) {
    pt.flatLine(p0, p1, a.color, 1.75, 1, '6 4')
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y)
    if (len > 1) [ux, uy] = [(p1.x - p0.x) / len, (p1.y - p0.y) / len]
  } else [ux, uy] = drawArrowBody(pt, p0, p1, a.color)
  if (!a.label) return
  const [tx, ty] = [p1.x + ux * 9, p1.y + uy * 9]
  const anchor = ux >= 0 ? 'start' : 'end'
  const [mx, my] = [(p0.x + p1.x) / 2, (p0.y + p1.y) / 2]
  pt.place(
    plainLabel(a.label),
    [
      { x: tx, y: ty + (uy > 0 ? 14 : -2), anchor },
      { x: tx - uy * 12, y: ty + ux * 12 + 5, anchor },
      { x: tx + uy * 12, y: ty - ux * 12 + 5, anchor },
      { x: mx + 8, y: my - 6, anchor: 'start' },
      { x: mx - 8, y: my + 16, anchor: 'end' }
    ],
    a.color
  )
}

const drawPoint = (pt: Painter, p: Content['points'][number]) => {
  const q = pt.project(p.at)
  pt.circle(q, 4.5, POINT_COLOR, true)
  if (!p.label) return
  pt.place(
    plainLabel(p.label),
    [
      { x: q.x + 8, y: q.y - 8, anchor: 'start' },
      { x: q.x - 8, y: q.y - 8, anchor: 'end' },
      { x: q.x + 8, y: q.y + 18, anchor: 'start' },
      { x: q.x - 8, y: q.y + 18, anchor: 'end' }
    ],
    POINT_COLOR
  )
}

const labelFace = (pt: Painter, corners: Projected[], label: string, color: string) => {
  const mx = corners.reduce((s, p) => s + p.x, 0) / corners.length
  const my = corners.reduce((s, p) => s + p.y, 0) / corners.length
  pt.place(
    plainLabel(label),
    [
      { x: mx, y: my + 5, anchor: 'middle' },
      { x: mx, y: my + 22, anchor: 'middle' },
      { x: mx, y: my - 12, anchor: 'middle' }
    ],
    color
  )
}

/** An angle mark on the floor (the xy-plane), its name just outside the middle. */
const drawArc = (pt: Painter, arc: PlotArc, scope: Scope, scale: number) => {
  const angles = arcAngles(arc, scope)
  if (!angles) return
  const [a0, a1] = angles
  const [cx, cy] = [arc.atX ?? 0, arc.atY ?? 0]
  // About ARC_PX on screen, whatever the zoom.
  const r = (ARC_PX * 1.3) / scale
  const at = (a: number, radius: number) =>
    pt.project([cx + radius * Math.cos(a), cy + radius * Math.sin(a), 0])
  if (isRightAngle(a0, a1)) {
    // The textbook square instead of an arc.
    const side = r * RIGHT_ANGLE_SIDE
    const corner = pt.project([
      cx + side * (Math.cos(a0) + Math.cos(a1)),
      cy + side * (Math.sin(a0) + Math.sin(a1)),
      0
    ])
    pt.flatLine(at(a0, side), corner, ARC_COLOR, 1.75)
    pt.flatLine(corner, at(a1, side), ARC_COLOR, 1.75)
  }
  const steps = isRightAngle(a0, a1) ? 0 : Math.max(8, Math.ceil(Math.abs(a1 - a0) * 20))
  for (let k = 0; k < steps; k++) {
    const [p, q] = [at(a0 + ((a1 - a0) * k) / steps, r), at(a0 + ((a1 - a0) * (k + 1)) / steps, r)]
    pt.flatLine(p, q, ARC_COLOR, 1.75)
  }
  if (!arc.label) return
  const mid = (a0 + a1) / 2
  const [near, far] = [at(mid, r * 1.45), at(mid, r * 1.8)]
  pt.place(
    plainLabel(fillValues(arc.label, scope)),
    [
      { x: near.x, y: near.y + 5, anchor: 'middle' },
      { x: far.x, y: far.y + 5, anchor: 'middle' }
    ],
    ARC_COLOR
  )
}

const meanDepth = (ps: Projected[]) => ps.reduce((s, p) => s + p.depth, 0) / ps.length

/**
 * The shapes for `spec` seen from `view`, in a `width` × `height` box: grid,
 * faces, axes, drop lines, arrows, points, then every label on top. Faces
 * and arrows are each painted far to near. `values` are the sliders'
 * current positions.
 */
export const buildScene3D = (
  spec: PlotSpec,
  width: number,
  height: number,
  view: View,
  frame: Frame,
  values: Scope = {}
): Scene => {
  const content = contentOf(spec, scopeFor(spec, values))
  if ('error' in content) return content
  const pt = new Painter(width, height, view, frame)

  // Extent from everywhere the sliders reach, like the frame, so the axes
  // don't grow and shrink while a slider moves.
  const extent = extentOf(reachablePoints(spec) ?? contentPoints(content))

  drawGrid(pt, extent)

  // Translucent, so what's behind a face still shows through it.
  const faces = content.polygons
    .map((f) => ({ ...f, projected: f.corners.map((c) => pt.project(c)) }))
    .sort((a, b) => meanDepth(a.projected) - meanDepth(b.projected))
  for (const f of faces) pt.polygon(f.projected, f.color, 0.2, 0.7)

  drawAxes(pt, extent)
  for (const a of content.arrows) if (!a.dashed) drawDrop(pt, a.to, a.color)
  for (const p of content.points) drawDrop(pt, p.at, POINT_COLOR)

  const depthOf = (a: Arrow3) => meanDepth([pt.project(a.from), pt.project(a.to)])
  for (const a of [...content.arrows].sort((a, b) => depthOf(a) - depthOf(b))) drawArrow(pt, a)
  for (const p of content.points) drawPoint(pt, p)
  for (const f of faces) if (f.label) labelFace(pt, f.projected, f.label, f.color)
  for (const arc of spec.arcs ?? []) drawArc(pt, arc, scopeFor(spec, values), frame.scale)

  return { shapes: [...pt.shapes, ...pt.labels] }
}
