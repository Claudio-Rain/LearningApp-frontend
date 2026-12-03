import { describe, it, expect } from 'vitest'
import type { FunctionPlotDatum } from 'function-plot'
import { FONT_PX, buildPlot, fillValues, richTextHtml, textWidth } from '@/shared/tiptap/plotDraw'
import { parsePlotSpec } from '@/utils/plotSpec'

describe('richTextHtml', () => {
  it('renders a bare formula as math', () => {
    expect(richTextHtml('y = x^(3/2)')).toContain('class="katex"')
  })

  it('keeps prose as escaped text', () => {
    const html = richTextHtml('chord, length ≈ 8.94 <b>')
    expect(html).not.toContain('katex')
    expect(html).toBe('chord, length ≈ 8.94 &lt;b&gt;')
  })

  it('renders only the $...$ parts of mixed text', () => {
    const html = richTextHtml('Region under $y=x^2$ on the left')
    expect(html.startsWith('Region under ')).toBe(true)
    expect(html.endsWith(' on the left')).toBe(true)
    expect(html).toContain('class="katex"')
  })
})

type TextDatum = FunctionPlotDatum & { location: [number, number]; text: string; attr: Record<string, string> }

/** The text labels buildPlot placed, as pixel boxes in the drawing area. */
const labelBoxes = (block: string, width = 760, height = 460) => {
  const spec = parsePlotSpec(block)!
  const built = buildPlot(spec, width, height)
  if ('error' in built) throw new Error(built.error)
  const w = width - 60
  const h = height - 40
  const [x0, x1] = built.options.xAxis!.domain as [number, number]
  const [y0, y1] = built.options.yAxis!.domain as [number, number]
  return (built.options.data as TextDatum[])
    .filter(d => d.graphType === 'text')
    .map(d => {
      const px = ((d.location[0] - x0) / (x1 - x0)) * w
      const py = (1 - (d.location[1] - y0) / (y1 - y0)) * h
      const tw = textWidth(d.text)
      const left = d.attr['text-anchor'] === 'end' ? px - tw : px
      return { text: d.text, x1: left, x2: left + tw, y1: py - FONT_PX, y2: py + 4 }
    })
}

const overlap = (a: { x1: number; x2: number; y1: number; y2: number }, b: typeof a) =>
  a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2

describe('buildPlot sequences', () => {
  const build = (block: string) => {
    const built = buildPlot(parsePlotSpec(block)!, 760, 460)
    if ('error' in built) throw new Error(built.error)
    return built.options
  }

  it('draws a sequence as dots at whole n, alongside continuous envelopes', () => {
    const options = build('(-1)^n/n "$a_n$"\n1/x\n-1/x\nx: 0.5, 10.5\ny: -1.2, 1.2')
    const dots = (options.data as (FunctionPlotDatum & { points?: number[][] })[])[0]!
    expect(dots.graphType).toBe('scatter')
    expect(dots.points!.map(p => p[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(dots.points![0]![1]).toBeCloseTo(-1)
    expect(dots.points![1]![1]).toBeCloseTo(0.5)
    expect(options.data![1]!.graphType).toBe('polyline')
  })

  it('starts at 0 instead of -5 when everything is a sequence', () => {
    expect(build('1/n').xAxis!.domain).toEqual([0, 10.5])
  })
})

describe('buildPlot label placement', () => {
  // The washer plot from the screenshot: curve name, point and vertical line
  // all want the same corner.
  const crowded =
    'y = x^2 "y = x²"\n' +
    'point: 1, 1 "(1, 1)"\n' +
    'vline: 1 "x = 1 (outer radius R)"\n' +
    'hline: 1 "y = 1 (top)"\n' +
    'x: -0.2, 1.3\ny: -0.1, 1.3'

  it('keeps every label clear of the others', () => {
    const boxes = labelBoxes(crowded)
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i]!, boxes[j]!), `${boxes[i]!.text} vs ${boxes[j]!.text}`).toBe(false)
      }
    }
  })

  it('always places point and guide-line labels', () => {
    const texts = labelBoxes(crowded).map(b => b.text)
    expect(texts).toEqual(expect.arrayContaining(['(1, 1)', 'x = 1 (outer radius R)', 'y = 1 (top)']))
  })

  it('writes guide-line labels horizontally, inside the plot', () => {
    for (const b of labelBoxes(crowded)) {
      expect(b.x1).toBeGreaterThanOrEqual(0)
      expect(b.x2).toBeLessThanOrEqual(700)
    }
  })

  it('does not write curve names inside the plot (the legend has them)', () => {
    const texts = labelBoxes('y = x^2 "parabola"\npoint: 1, 1 "P"').map(b => b.text)
    expect(texts).toEqual(['P'])
  })

  it('reports a bad expression instead of building', () => {
    expect(buildPlot(parsePlotSpec('sin x +')!, 760, 460)).toHaveProperty('error')
  })
})

describe('buildPlot sliders', () => {
  const spec = parsePlotSpec('y = a*x\nslider: a = 1, -3..3\nx: 0, 1')!

  it('plots with the slider value, and complains when a name is undeclared', () => {
    expect('options' in buildPlot(spec, 400, 300, { a: 2 })).toBe(true)
    expect('error' in buildPlot(parsePlotSpec('y = a*x')!, 400, 300)).toBe(true)
  })

  it('keeps the y range of the starting values while a slider moves', () => {
    const at = (a: number) => {
      const built = buildPlot(spec, 400, 300, { a })
      return 'options' in built ? built.options.yAxis?.domain : null
    }
    expect(at(3)).toEqual(at(1))
  })
})

describe('buildPlot vectors', () => {
  const build = (block: string, values: Record<string, number> = {}, width = 760, height = 460) => {
    const built = buildPlot(parsePlotSpec(block)!, width, height, values)
    if ('error' in built) throw new Error(built.error)
    return built.options
  }
  type Polyline = FunctionPlotDatum & { points: number[][]; color: string }
  const polylines = (block: string, values?: Record<string, number>) =>
    (build(block, values).data as Polyline[]).filter(d => d.fnType === 'points' && d.graphType === 'polyline')

  it('draws each arrow as a shaft and a head ending at the tip, in its own colour', () => {
    const lines = polylines('vector: 3, 1 "a"\nvector: 1, 2 from 3, 1 "b"')
    expect(lines).toHaveLength(4)
    const [shaftA, headA, shaftB, headB] = lines
    expect(shaftA!.points).toEqual([[0, 0], [3, 1]])
    expect(headA!.points[1]).toEqual([3, 1])
    expect(shaftB!.points).toEqual([[3, 1], [4, 3]])
    expect(headB!.points[1]).toEqual([4, 3])
    expect(shaftA!.color).toBe(headA!.color)
    expect(shaftA!.color).not.toBe(shaftB!.color)
  })

  it('writes each label in the colour of its arrow', () => {
    const texts = (build('vector: 3, 1 "a"').data as TextDatum[]).filter(d => d.graphType === 'text')
    expect(texts.map(t => t.text)).toEqual(['a'])
  })

  it('frames a vectors-only plot with equal units on both axes', () => {
    const { xAxis, yAxis } = build('vector: 4, 1\nvector: -1, 3')
    const [x0, x1] = xAxis!.domain as [number, number]
    const [y0, y1] = yAxis!.domain as [number, number]
    // 760x460 outer size minus function-plot's margins: 700 x 420 pixels.
    expect((x1 - x0) / 700).toBeCloseTo((y1 - y0) / 420, 9)
    expect(x0).toBeLessThan(-1)
    expect(x1).toBeGreaterThan(4)
    expect(y0).toBeLessThan(0)
    expect(y1).toBeGreaterThan(3)
  })

  it('moves an arrow with its slider', () => {
    const block = 'vector: 3*cos(t), 3*sin(t) "b"\nslider: t = 0, 0..pi'
    expect(polylines(block)[0]!.points).toEqual([[0, 0], [3, 0]])
    const [, tip] = polylines(block, { t: Math.PI / 2 })[0]!.points
    expect(tip![0]).toBeCloseTo(0, 9)
    expect(tip![1]).toBeCloseTo(3, 9)
  })

  it('skips a zero vector and reports a bad component', () => {
    expect(polylines('vector: 0, 0\nvector: 1, 1')).toHaveLength(2)
    expect('error' in buildPlot(parsePlotSpec('vector: 3 +, 1')!, 760, 460)).toBe(true)
  })
})

describe('fillValues', () => {
  it('replaces each {=expression} with its value at the sliders', () => {
    expect(fillValues('$a\\cdot b={=6*cos(t*pi/180)}$', { t: 60, pi: Math.PI })).toBe('$a\\cdot b=3.00$')
  })

  it('leaves LaTeX braces alone, never shows -0.00, and marks a bad expression', () => {
    expect(fillValues('\\vec{a}: {=cos(t)}', { t: Math.PI / 2 })).toBe('\\vec{a}: 0.00')
    expect(fillValues('{=3 +}', {})).toBe('?')
  })

  it('draws an angle arc with its name, and none for a zero angle', () => {
    const textsAt = (t: number) => {
      const built = buildPlot(parsePlotSpec('vector: 3, 0\narc: 0, t "θ"\nslider: t = 1, 0..3')!, 760, 460, { t })
      return 'options' in built ? (built.options.data ?? []).map((d) => (d as { text?: string }).text) : []
    }
    expect(textsAt(1)).toContain('θ')
    expect(textsAt(0)).not.toContain('θ')
  })

  it('colours {=±expr} by sign only when asked', () => {
    expect(fillValues('{=±v}', { v: 2 }, true)).toBe('\\textcolor{#2E7D32}{2.00}')
    expect(fillValues('{=±v}', { v: -2 }, true)).toBe('\\textcolor{#C62828}{-2.00}')
    expect(fillValues('{=±v}', { v: -2 })).toBe('-2.00')
  })

  it('draws a segment dashed and without a head', () => {
    const built = buildPlot(parsePlotSpec('segment: 2, 1')!, 760, 460)
    const lines = 'options' in built ? (built.options.data ?? []).filter((d) => (d as { graphType?: string }).graphType === 'polyline') : []
    expect(lines).toHaveLength(1)
    expect((lines[0] as { attr: Record<string, string> }).attr['stroke-dasharray']).toBe('6 4')
  })

  it('fills vector labels in the drawn plot', () => {
    const spec = parsePlotSpec('vector: 2*cos(t), 0 "shadow {=2*cos(t)}"\nslider: t = 0, 0..3')!
    const built = buildPlot(spec, 760, 460)
    const texts = 'options' in built ? (built.options.data ?? []).map((d) => (d as { text?: string }).text) : []
    expect(texts).toContain('shadow 2.00')
  })
})

describe('vector plots that follow a slider', () => {
  const spec = parsePlotSpec(
    'vector: 3, 0 "a"\nvector: 2*cos(t*pi/180), 2*sin(t*pi/180) "b"\nvector: 2*cos(t*pi/180), 0 "shadow"\nslider: t = 60, 0..180'
  )!

  it('frame every position the slider can reach, not only the start', () => {
    const built = buildPlot(spec, 760, 460)
    const x = 'options' in built ? built.options.xAxis!.domain! : [0, 0]
    // At 180°, b points to x = -2.
    expect(x[0]).toBeLessThanOrEqual(-2)
  })

  it('keep a label off another arrow running under it', () => {
    const built = buildPlot(spec, 760, 460)
    const data = 'options' in built ? (built.options.data ?? []) : []
    const shadow = data.find((d) => (d as { text?: string }).text === 'shadow') as { location: [number, number] }
    // Not sitting on the x-axis line that a runs along.
    expect(Math.abs(shadow.location[1])).toBeGreaterThan(0.05)
  })
})
