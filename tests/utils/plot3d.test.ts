import { describe, expect, it } from 'vitest'
import { parsePlotSpec } from '@/utils/plotSpec'
import {
  DEFAULT_VIEW,
  buildScene3D,
  cameraAxes,
  fitFrame,
  niceStep,
  type Shape
} from '@/shared/tiptap/plot3d'

const W = 700
const H = 430

const sceneOf = (text: string, view = DEFAULT_VIEW, values = {}) => {
  const spec = parsePlotSpec(text)!
  const frame = fitFrame(spec, W, H, view)
  const scene = buildScene3D(spec, W, H, view, frame, values)
  if ('error' in scene) throw new Error(scene.error)
  return scene.shapes
}

const texts = (shapes: Shape[]) => shapes.flatMap((s) => (s.kind === 'text' ? [s.text] : []))

describe('cameraAxes', () => {
  it('is a right-handed frame: right × up = toward the viewer', () => {
    const { right: r, up: u, toward: t } = cameraAxes({ azimuth: 35, elevation: 20 })
    const cross = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]]
    cross.forEach((c, i) => expect(c).toBeCloseTo(t[i]!))
  })

  it('shows z pointing up and y to the right in the default view', () => {
    const { right, up } = cameraAxes(DEFAULT_VIEW)
    expect(up[2]).toBeGreaterThan(0.9)
    expect(right[1]).toBeGreaterThan(0.5)
  })
})

describe('niceStep', () => {
  it('rounds to 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(0.7)).toBe(1)
    expect(niceStep(1.6)).toBe(2)
    expect(niceStep(3)).toBe(5)
    expect(niceStep(12)).toBe(20)
  })
})

describe('buildScene3D', () => {
  const cross =
    'vector: 3, 1, 0 "a"\nvector: 1, 2.5, 0 "b"\nvector: 0, 0, 6.5 "a × b"\npolygon: 0,0,0; 3,1,0; 4,3.5,0; 1,2.5,0 "area 6.5"'

  it('draws every arrow, face and label, and names the axes', () => {
    const shapes = sceneOf(cross)
    expect(texts(shapes)).toEqual(
      expect.arrayContaining(['a', 'b', 'a × b', 'area 6.5', 'x', 'y', 'z'])
    )
    expect(shapes.some((s) => s.kind === 'polygon' && s.opacity < 1)).toBe(true)
  })

  it('keeps everything inside the box', () => {
    for (const s of sceneOf(cross)) {
      if (s.kind !== 'text') continue
      expect(s.x).toBeGreaterThanOrEqual(-1)
      expect(s.x).toBeLessThanOrEqual(W + 1)
      expect(s.y).toBeGreaterThanOrEqual(-1)
      expect(s.y).toBeLessThanOrEqual(H + 1)
    }
  })

  it('draws an arrow pointing at the camera as ⊙, not as a dot of a line', () => {
    const shapes = sceneOf('vector: 0, 0, 3 "k"', { azimuth: 0, elevation: 89.9 })
    expect(shapes.some((s) => s.kind === 'circle' && !s.fill && s.r === 7)).toBe(true)
  })

  it('drops a dashed line from a tip above the floor', () => {
    const dashed = sceneOf('vector: 1, 1, 2').filter((s) => s.kind === 'line' && s.dash === '4 3')
    expect(dashed).toHaveLength(1)
  })

  it('follows the sliders', () => {
    const at = (t: number) =>
      sceneOf('vector: cos(t), sin(t), 1 "v"\nslider: t = 0, 0..pi', DEFAULT_VIEW, { t }).find(
        (s) => s.kind === 'text' && s.text === 'v'
      )
    expect(at(0)).not.toEqual(at(2))
  })

  it('draws an angle arc on the floor', () => {
    const shapes = sceneOf('vector: 2, 0, 0 "a"\nvector: 0, 2, 0 "b"\narc: 0, pi/2 "θ"')
    expect(texts(shapes)).toContain('θ')
  })

  it('draws a right angle as a square: two strokes instead of an arc', () => {
    const grey = (text: string) =>
      sceneOf(text).filter((s) => s.kind === 'line' && s.color === '#B0BEC5')
    expect(grey('vector: 2, 0, 0\narc: 0, pi/2')).toHaveLength(2)
    expect(grey('vector: 2, 0, 0\narc: 0, 1').length).toBeGreaterThan(2)
  })

  it('draws a segment dashed, with no drop line', () => {
    const shapes = sceneOf('segment: 1, 1, 2')
    expect(shapes.filter((s) => s.kind === 'line' && s.dash === '6 4')).toHaveLength(1)
    expect(shapes.filter((s) => s.kind === 'line' && s.dash === '4 3')).toHaveLength(0)
  })

  it('reports a bad component instead of throwing', () => {
    const spec = parsePlotSpec('vector: 3 +, 1, 0')!
    const scene = buildScene3D(spec, W, H, DEFAULT_VIEW, { target: [0, 0, 0], scale: 40 })
    expect('error' in scene).toBe(true)
  })
})
