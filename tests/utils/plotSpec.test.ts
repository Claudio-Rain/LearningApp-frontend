import { describe, it, expect } from 'vitest'
import { is3D, isSequence, normalizeExpression, parseNumber, parsePlotSpec, plainLabel, plotSpecToText } from '@/utils/plotSpec'
import { markdownToTiptap } from '@/utils/markdown'
import { extractText } from '@/utils/claude/text'

describe('normalizeExpression', () => {
  it.each([
    ['y = x^2', 'x^2'],
    ['f(x) = 3x - 1', '3x - 1'],
    ['ln(x) + arcsin(x)', 'log(x) + asin(x)'],
    ['sen(x)', 'sin(x)'],
    ['2π·x − x²', '2pi*x - x^2'],
    ['√(x)', 'sqrt(x)'],
    ['e^(-x^2)', 'e^(-x^2)'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeExpression(input)).toBe(expected)
  })

  it('leaves words that merely contain an alias alone', () => {
    expect(normalizeExpression('sinh(x) + tan(x)')).toBe('sinh(x) + tan(x)')
  })
})

describe('isSequence', () => {
  it.each([
    ['(-1)^n/n', true],
    ['y = 1/n', true],
    ['2n + 1', true],
    ['1/x', false],
    ['x^n', false],
    ['sin(x)', false],
    ['ln(x)', false],
  ])('%s -> %s', (fn, expected) => {
    expect(isSequence(fn)).toBe(expected)
  })
})

describe('parseNumber', () => {
  it.each([
    ['3', 3],
    ['-2.5', -2.5],
    ['.5', 0.5],
    ['pi', Math.PI],
    ['-pi', -Math.PI],
    ['2pi', 2 * Math.PI],
    ['-2pi', -2 * Math.PI],
    ['pi/2', Math.PI / 2],
    ['3pi/4', (3 * Math.PI) / 4],
    ['π', Math.PI],
  ])('%s', (input, expected) => {
    expect(parseNumber(input)).toBeCloseTo(expected)
  })

  it.each(['', '-', 'abc', '2x', 'auto'])('rejects %j', input => {
    expect(parseNumber(input)).toBeNull()
  })
})

describe('parsePlotSpec', () => {
  it('reads functions and every setting', () => {
    expect(
      parsePlotSpec('y = x^2 - 3x\nsin(x)/x\nx: -2pi, 2pi\ny: -2, 4\ntangent\narea: 0, 3')
    ).toEqual({
      functions: ['x^2 - 3x', 'sin(x)/x'],
      xDomain: [-2 * Math.PI, 2 * Math.PI],
      yDomain: [-2, 4],
      tangent: true,
      area: [0, 3],
    })
  })

  it('accepts Spanish keywords and range separators', () => {
    expect(parsePlotSpec('f(x) = x^3\nx: [-3 .. 3]\ntangente\nárea: 0 a 2')).toEqual({
      functions: ['x^3'],
      xDomain: [-3, 3],
      tangent: true,
      area: [0, 2],
    })
  })

  it('treats "y: <expression>" as a function, not a range', () => {
    expect(parsePlotSpec('y: 2x + 1')?.functions).toEqual(['2x + 1'])
  })

  it('orders reversed ranges and ignores comments', () => {
    expect(parsePlotSpec('# parabola\nx^2\nx: 5, -5')?.xDomain).toEqual([-5, 5])
  })

  it('reads labels, title, points and guide lines', () => {
    expect(
      parsePlotSpec(
        'title: ε-δ for $f(x)=x^2$\n' +
          'y = x^2 "f(x)"\n' +
          '1.5\n' +
          'y = 0.5 “L − ε”\n' +
          'point: 1, 1 "(a, L)"\n' +
          'punto: -pi, 0\n' +
          'vline: 0.71 "a − δ"\n' +
          'hline: 1.5'
      )
    ).toEqual({
      title: 'ε-δ for $f(x)=x^2$',
      functions: ['x^2', '1.5', '0.5'],
      labels: ['f(x)', '', 'L − ε'],
      points: [{ x: 1, y: 1, label: '(a, L)' }, { x: -Math.PI, y: 0 }],
      lines: [{ axis: 'x', at: 0.71, label: 'a − δ' }, { axis: 'y', at: 1.5 }],
    })
  })

  it('leaves labels out entirely when no curve is named', () => {
    expect(parsePlotSpec('x^2\nsin(x)')).toEqual({ functions: ['x^2', 'sin(x)'] })
  })

  it('round-trips labels, title and marks', () => {
    const text = 'title: Limit\ny = x^2 "f(x)"\ny = 1\npoint: 1, 1 "(a, L)"\nvline: pi/2 "a"\nx: 0, 2\ny: 0, 2'
    const spec = parsePlotSpec(text)!
    expect(plotSpecToText(spec)).toBe(text)
    expect(parsePlotSpec(plotSpecToText(spec))).toEqual(spec)
  })

  it('returns null without any function', () => {
    expect(parsePlotSpec('x: -1, 1\ntangent')).toBeNull()
  })

  it('round-trips through plotSpecToText', () => {
    const spec = parsePlotSpec('x^2\n1/x\nx: -pi/2, 3pi/2\narea: 0.5, 2\ntangent')!
    expect(parsePlotSpec(plotSpecToText(spec))).toEqual(spec)
    expect(plotSpecToText(spec)).toContain('x: -pi/2, 3pi/2')
  })
})

describe('plainLabel', () => {
  it.each([
    ['$L+\\varepsilon$', 'L+ε'],
    ['$a-\\delta$', 'a-δ'],
    ['$f(x)=x^2$', 'f(x)=x²'],
    ['$x^{-1}$', 'x⁻¹'],
    ['(a, L)', '(a, L)'],
    ['$\\frac{1}{x}$', '1/x'],
    ['$\\sqrt{x}$', '√x'],
    ['y = x^(3/2)', 'y = x³ᐟ²'],
    ['x^10 + x^n', 'x¹⁰ + xⁿ'],
    ['e^(x+y)', 'e^(x+y)'],
    ['-b_n', '-bₙ'],
    ['a_{n+1}', 'aₙ₊₁'],
  ])('%s -> %s', (input, expected) => {
    expect(plainLabel(input)).toBe(expected)
  })
})

describe('```plot blocks', () => {
  it('become functionPlot nodes', () => {
    const doc = markdownToTiptap('Look:\n\n```plot\ny = sin(x)/x\nx: -10, 10\n```\n')
    expect(doc.content?.[1]).toEqual({
      type: 'functionPlot',
      attrs: { functions: ['sin(x)/x'], xDomain: [-10, 10] },
    })
  })

  it('stay a code block when they hold no function', () => {
    const doc = markdownToTiptap('```plot\nx: -1, 1\n```')
    expect(doc.content?.[0]?.type).toBe('codeBlock')
  })

  it('go back to Claude as the same ```plot text', () => {
    const doc = markdownToTiptap('```plot\ny = x^2\ntangent\n```')
    expect(extractText(doc).trim()).toBe('```plot\ny = x^2\ntangent\n```')
  })
})

describe('sliders', () => {
  it('reads a slider with its start value, range and label', () => {
    const spec = parsePlotSpec('y = a*sin(x)\nslider: a = 1, -3..3 "amplitude"')
    expect(spec?.functions).toEqual(['a*sin(x)'])
    expect(spec?.params).toEqual([{ name: 'a', value: 1, min: -3, max: 3, label: 'amplitude' }])
  })

  it('takes pi multiples and Spanish, and clamps the start into the range', () => {
    expect(parsePlotSpec('sin(k*x)\ndeslizador: k = 9, 0, 2pi')?.params).toEqual([
      { name: 'k', value: 2 * Math.PI, min: 0, max: 2 * Math.PI },
    ])
  })

  it('drops sliders on reserved or repeated names, and malformed ones, without making them functions', () => {
    const spec = parsePlotSpec('x\nslider: x = 1, 0..2\nslider: pi = 1, 0..2\nslider: a = 1, 0..2\nslider: a = 2, 0..3\nslider: b = oops')
    expect(spec?.functions).toEqual(['x'])
    expect(spec?.params?.map(p => p.name)).toEqual(['a'])
  })

  it('goes back to text unchanged', () => {
    const text = 'y = a*x^2 + b\nslider: a = 1, -2..2 "a"\nslider: b = 0, -pi..pi'
    expect(plotSpecToText(parsePlotSpec(text)!)).toBe(text)
  })
})

describe('vectors', () => {
  it('reads arrows from the origin and from a point, with labels', () => {
    const spec = parsePlotSpec('vector: 3, 1 "a"\nvector: 1, 2 from 3, 1 "b"\nvector: (2, -1)')!
    expect(spec.functions).toEqual([])
    expect(spec.vectors).toEqual([
      { x: '3', y: '1', label: 'a' },
      { x: '1', y: '2', fromX: '3', fromY: '1', label: 'b' },
      { x: '2', y: '-1' },
    ])
  })

  it('keeps components that are expressions, commas inside calls included', () => {
    const spec = parsePlotSpec('vector: 3*cos(t), max(1, t) "b"\nslider: t = 1, 0..pi')!
    expect(spec.vectors).toEqual([{ x: '3*cos(t)', y: 'max(1, t)', label: 'b' }])
  })

  it('drops a malformed vector line instead of reading it as a function', () => {
    expect(parsePlotSpec('vector: 3\nvector: 1, 2 from 4')).toBeNull()
    expect(parsePlotSpec('x^2\nvector: oops')!.functions).toEqual(['x^2'])
  })

  it('round-trips through the text form', () => {
    const text = 'title: Sum\nvector: 3, 1 "a"\nvector: 1, 2 from 3, 1 "b"\nvector: 4, 3 "a + b"'
    const spec = parsePlotSpec(text)!
    expect(parsePlotSpec(plotSpecToText(spec))).toEqual(spec)
  })

  it('becomes a plot node from markdown, with no function needed', () => {
    const doc = markdownToTiptap('```plot\nvector: 3, 1 "a"\n```')
    expect(doc.content?.[0]).toMatchObject({ type: 'functionPlot', attrs: { functions: [], vectors: [{ x: '3', y: '1' }] } })
  })
})

describe('3D plots', () => {
  const text = [
    'title: $\\vec{a}\\times\\vec{b}$',
    'vector: 3, 1, 0 "a"',
    'vector: 0, 0, 2 from 3, 1, 0 "up"',
    'polygon: 0, 0, 0; 3, 1, 0; 4, 3.5, 0; 1, 2.5, 0 "area 6.5"',
    'view: 35, 20',
    'point: 1, 0, 2 "A"',
  ].join('\n')

  it('reads z components, faces, 3D points and the camera', () => {
    const spec = parsePlotSpec(text)!
    expect(spec.vectors).toEqual([
      { x: '3', y: '1', z: '0', label: 'a' },
      { x: '0', y: '0', z: '2', fromX: '3', fromY: '1', fromZ: '0', label: 'up' },
    ])
    expect(spec.polygons).toEqual([{ points: [[0, 0, 0], [3, 1, 0], [4, 3.5, 0], [1, 2.5, 0]], label: 'area 6.5' }])
    expect(spec.points).toEqual([{ x: 1, y: 0, z: 2, label: 'A' }])
    expect(spec.view).toEqual([35, 20])
    expect(is3D(spec)).toBe(true)
  })

  it('round-trips through the text form', () => {
    const spec = parsePlotSpec(text)!
    expect(plotSpecToText(spec)).toBe(text)
    expect(parsePlotSpec(plotSpecToText(spec))).toEqual(spec)
  })

  it('stays 2D without a z, a face or a view', () => {
    expect(is3D(parsePlotSpec('vector: 3, 1\npoint: 1, 1')!)).toBe(false)
  })

  it('takes a face with z left out as lying on the floor, and drops one with too few corners', () => {
    expect(parsePlotSpec('polygon: 0,0; 1,0; 0,1')!.polygons).toEqual([{ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] }])
    expect(parsePlotSpec('polygon: 0,0,0; 1,0,0')).toBeNull()
  })
})

describe('slider marks and segments', () => {
  it('reads marks inside the range, sorted, and round-trips', () => {
    const text = 'vector: 3, 0 "a"\nsegment: 0, -2 from 1, 2 "ray"\nslider: t = 60, 0..180 marks 0, 90, 180 "θ (°)"'
    const spec = parsePlotSpec(text)!
    expect(spec.params).toEqual([{ name: 't', value: 60, min: 0, max: 180, marks: [0, 90, 180], label: 'θ (°)' }])
    expect(spec.vectors![1]).toEqual({ x: '0', y: '-2', fromX: '1', fromY: '2', dashed: true, label: 'ray' })
    expect(plotSpecToText(spec)).toBe(text)
  })

  it('drops marks outside the range', () => {
    expect(parsePlotSpec('x\nslider: a = 1, 0..2 marks 3, 1, -1')!.params![0]!.marks).toEqual([1])
  })
})

describe('angle arcs', () => {
  it('reads an arc around the origin or a point, and round-trips', () => {
    const text = 'vector: 3, 0 "a"\narc: 0, t*pi/180 "θ"\narc: 0, pi/2 at 2, 0\nslider: t = 60, 0..180 "θ (°)"'
    const spec = parsePlotSpec(text)!
    expect(spec.arcs).toEqual([
      { from: '0', to: 't*pi/180', label: 'θ' },
      { from: '0', to: 'pi/2', atX: 2, atY: 0 },
    ])
    expect(parsePlotSpec(plotSpecToText(spec))).toEqual(spec)
    expect(is3D(spec)).toBe(false)
  })

  it('drops a malformed arc instead of reading it as a function', () => {
    expect(parsePlotSpec('x^2\narc: 1')!.functions).toEqual(['x^2'])
  })
})

describe('vector components in brackets', () => {
  it('unwraps only brackets around the whole pair', () => {
    expect(parsePlotSpec('vector: [4, 2]')!.vectors).toEqual([{ x: '4', y: '2' }])
    expect(parsePlotSpec('vector: sin(t), cos(t)\nslider: t = 1, 0..3')!.vectors).toEqual([{ x: 'sin(t)', y: 'cos(t)' }])
    expect(parsePlotSpec('vector: (a+1), (2)\nslider: a = 1, 0..3')!.vectors).toEqual([{ x: '(a+1)', y: '(2)' }])
  })
})
