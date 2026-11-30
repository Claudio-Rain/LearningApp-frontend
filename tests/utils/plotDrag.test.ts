import { describe, expect, it } from 'vitest'
import { parsePlotSpec } from '@/utils/plotSpec'
import { dragTargets, tipOf, tipText, valueForPointer } from '@/shared/tiptap/plotDrag'

// Data units straight to pixels, y up: enough to test the search.
const toScreen = (p: [number, number, number]) => ({ x: p[0] * 100, y: -p[1] * 100 })

const spec = parsePlotSpec(
  'vector: 3, 0 "a"\nvector: 2*cos(t*pi/180), 2*sin(t*pi/180) "b"\nsegment: 0, -1 from 1, 1\nslider: t = 60, 0..180 marks 0, 90, 180 "θ (°)"'
)!

describe('dragTargets', () => {
  it('finds vectors whose tip follows a slider, not fixed ones or segments', () => {
    expect(dragTargets(spec).map((t) => [t.index, t.param.name])).toEqual([[1, 't']])
  })
})

describe('valueForPointer', () => {
  const target = dragTargets(spec)[0]!

  it('picks the slider value that brings the tip under the pointer', () => {
    const at = (deg: number) =>
      toScreen([2 * Math.cos((deg * Math.PI) / 180), 2 * Math.sin((deg * Math.PI) / 180), 0])
    expect(valueForPointer(spec, target, {}, at(37), toScreen)).toBeCloseTo(37, 1)
    // Far out along the same direction still means that angle.
    expect(
      valueForPointer(spec, target, {}, { x: at(120).x * 3, y: at(120).y * 3 }, toScreen)
    ).toBeCloseTo(120, 1)
  })

  it('snaps onto a mark nearby', () => {
    const near90 = toScreen([
      2 * Math.cos((88 * Math.PI) / 180),
      2 * Math.sin((88 * Math.PI) / 180),
      0
    ])
    expect(valueForPointer(spec, target, {}, near90, toScreen)).toBe(90)
  })
})

describe('tipText', () => {
  it('shows a 2D tip with two coordinates and a 3D one with three', () => {
    const v = spec.vectors![1]!
    expect(tipText(v, tipOf(v, { t: 90, pi: Math.PI })!, 'b')).toBe('b = (0.00, 2.00)')
    const w = parsePlotSpec('vector: 1, 2, 3')!.vectors![0]!
    expect(tipText(w, tipOf(w, {})!, '')).toBe('tip = (1.00, 2.00, 3.00)')
  })
})
