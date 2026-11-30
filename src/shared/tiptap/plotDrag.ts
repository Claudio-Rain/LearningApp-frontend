// Dragging an arrow's tip instead of its slider.
//
// A vector whose components use a slider (vector: 2*cos(t), 2*sin(t)) can be
// grabbed by its tip: while dragging, the slider takes whichever value puts
// the tip nearest the pointer. That works for any expression, in 2D and 3D,
// without solving anything: the range is sampled, then the best sample is
// refined. The caller says how a 3D position lands on the screen.

import type { PlotParam, PlotSpec, PlotVector } from '@/utils/plotSpec'
import { scopeFor, valueOf } from './plotDraw'

export type Vec3 = [number, number, number]
type Scope = Record<string, number>
type ToScreen = (p: Vec3) => { x: number; y: number }

export interface DragTarget {
  /** Index in spec.vectors. */
  index: number
  /** The slider the tip follows. */
  param: PlotParam
}

const uses = (expr: string | undefined, name: string) =>
  !!expr && new RegExp(`(^|[^a-zA-Z0-9_])${name}([^a-zA-Z0-9_]|$)`).test(expr)

/** The arrows that can be dragged: real vectors (not segments) whose tip follows a slider. */
export const dragTargets = (spec: PlotSpec): DragTarget[] =>
  (spec.vectors ?? []).flatMap((v, index) => {
    if (v.dashed) return []
    const param = (spec.params ?? []).find(p => [v.x, v.y, v.z].some(e => uses(e, p.name)))
    return param ? [{ index, param }] : []
  })

/** Where an arrow's tip is, at these slider values. */
export const tipOf = (v: PlotVector, scope: Scope): Vec3 | null => {
  try {
    const value = (e: string | undefined) => (e === undefined ? 0 : valueOf(e, scope))
    const tip: Vec3 = [value(v.fromX) + value(v.x), value(v.fromY) + value(v.y), value(v.fromZ) + value(v.z)]
    return tip.every(Number.isFinite) ? tip : null
  } catch {
    return null
  }
}

/** The text shown by a tip while hovering or dragging: "b = (1.00, 1.73)". */
export const tipText = (v: PlotVector, tip: Vec3, name: string): string => {
  const parts = (v.z === undefined && v.fromZ === undefined ? tip.slice(0, 2) : tip).map(n =>
    (Math.abs(n) < 0.005 ? 0 : n).toFixed(2)
  )
  return `${name || 'tip'} = (${parts.join(', ')})`
}

const SAMPLES = 240

/**
 * The slider value that brings target's tip nearest `pointer` (screen
 * pixels), snapped to a mark within `snap` of the range.
 */
export const valueForPointer = (
  spec: PlotSpec,
  target: DragTarget,
  values: Scope,
  pointer: { x: number; y: number },
  toScreen: ToScreen,
  snap = 0.025
): number | null => {
  const v = spec.vectors?.[target.index]
  if (!v) return null
  const { name, min, max } = target.param
  const distance = (t: number) => {
    const tip = tipOf(v, scopeFor(spec, { ...values, [name]: t }))
    if (!tip) return Infinity
    const s = toScreen(tip)
    return Math.hypot(s.x - pointer.x, s.y - pointer.y)
  }
  let best = min
  let bestD = Infinity
  for (let k = 0; k <= SAMPLES; k++) {
    const t = min + ((max - min) * k) / SAMPLES
    const d = distance(t)
    if (d < bestD) [best, bestD] = [t, d]
  }
  if (!Number.isFinite(bestD)) return null
  // Refine between the neighbouring samples (ternary search).
  const step = (max - min) / SAMPLES
  let [lo, hi] = [Math.max(min, best - step), Math.min(max, best + step)]
  for (let i = 0; i < 30; i++) {
    const [m1, m2] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3]
    if (distance(m1) < distance(m2)) hi = m2
    else lo = m1
  }
  const refined = (lo + hi) / 2
  const mark = (target.param.marks ?? []).find(m => Math.abs(m - refined) <= (max - min) * snap)
  return mark ?? refined
}
