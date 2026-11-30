// What a function plot shows, independent of how it's drawn.
//
// A plot is stored as attrs on the `functionPlot` Tiptap node, and travels as
// text in a ```plot fenced block (what Claude writes, and what extractText
// sends back to Claude). The text form is one setting per line:
//
//   ```plot
//   title: ε-δ definition for $f(x)=x^2$
//   y = x^2 - 3x "f(x)"
//   sin(x)/x
//   point: 1, 1 "(a, L)"
//   hline: 1.5 "L + ε"
//   vline: 0.71 "a − δ"
//   x: -2pi, 2pi
//   y: -2, 4
//   tangent
//   area: 0, 3
//   slider: a = 1, -3..3 "amplitude"
//   vector: 3, 1 "a"
//   vector: 1, 2 from 3, 1 "b"
//   ```
//
// A slider declares a parameter the functions can use (y = a*sin(x)); the
// plot shows a slider for it and redraws as it's dragged.
//
// A vector is an arrow from the origin (or from the point after "from") with
// these components; components may use sliders (vector: 3*cos(t), 3*sin(t)).
// A plot may hold only vectors, with no function at all.
//
// Vectors and points take an optional third component (vector: 3, 1, 0).
// Any z, a `polygon` or a `view` makes it a 3D plot: functions are left out
// and the vectors are drawn in a rotatable 3D frame (plot3d.ts):
//
//   ```plot
//   vector: 3, 1, 0 "a"
//   vector: 1, 2.5, 0 "b"
//   vector: 0, 0, 6.5 "a × b"
//   polygon: 0, 0, 0; 3, 1, 0; 4, 3.5, 0; 1, 2.5, 0 "area 6.5"
//   point: 1, 0, 0 "A"
//   view: 35, 20
//   ```
//
// A polygon is a shaded flat face (a parallelogram, a triangle, a side of a
// box); `view` is the camera's azimuth and elevation in degrees.
//
// Any line that isn't a setting is a function of x. A trailing "quoted text"
// on a function, point or line is its label. This file has no DOM and no
// plotting code, so it runs in the extension's service worker too.

export interface PlotPoint {
  x: number
  y: number
  /** Only in 3D plots. */
  z?: number
  label?: string
}

/**
 * An angle mark: an arc from angle `from` to angle `to` (radians,
 * expressions that may use sliders), around (atX, atY) or the origin, in the
 * xy-plane, with its name at the middle.
 */
export interface PlotArc {
  from: string
  to: string
  atX?: number
  atY?: number
  label?: string
}

/** A shaded flat face in a 3D plot, through these corners in order. */
export interface PlotPolygon {
  points: [number, number, number][]
  label?: string
}

export interface PlotLine {
  /** 'x' is a vertical line at x = at; 'y' a horizontal one at y = at. */
  axis: 'x' | 'y'
  at: number
  label?: string
}

/** A named constant the functions use, adjustable with a slider. */
export interface PlotParam {
  name: string
  /** Where the slider starts. */
  value: number
  min: number
  max: number
  /** Values worth stopping at (0°, 90°…): ticks under the slider, which snaps to them. */
  marks?: number[]
  label?: string
}

/**
 * An arrow: components (x, y), drawn from (fromX, fromY), else from the
 * origin. Each is an expression, so it can follow the sliders.
 */
export interface PlotVector {
  x: string
  y: string
  /** A third component makes the plot 3D. */
  z?: string
  fromX?: string
  fromY?: string
  fromZ?: string
  /** A helper line: dashed, no arrowhead ("segment:" in the text form). */
  dashed?: boolean
  label?: string
}

export interface PlotSpec {
  /** Expressions in x, as the user typed them. May be empty when there are vectors. */
  functions: string[]
  /** Names for the functions, by index; '' (or missing) means unnamed. */
  labels?: string[]
  /** Caption above the plot; may hold $...$ math. */
  title?: string
  /** Marked points, e.g. the (a, L) of a limit. */
  points?: PlotPoint[]
  /** Labelled guide lines, e.g. the ε and δ bands. */
  lines?: PlotLine[]
  /** Visible x range; absent means the default. */
  xDomain?: [number, number] | null
  /** Visible y range; absent means fitted to the functions. */
  yDomain?: [number, number] | null
  /** Show the tangent line of the first function, following the pointer. */
  tangent?: boolean
  /** Shade the area under the first function between these x values. */
  area?: [number, number] | null
  /** Parameters the functions use, each with a slider under the plot. */
  params?: PlotParam[]
  /** Arrows, e.g. two vectors and their sum. */
  vectors?: PlotVector[]
  /** Angle marks between arrows. */
  arcs?: PlotArc[]
  /** Shaded faces; 3D only. */
  polygons?: PlotPolygon[]
  /** 3D camera: azimuth and elevation in degrees. */
  view?: [number, number] | null
}

/** Whether a spec draws anything: a curve, an arrow or a face. */
export const hasPlotContent = (spec: Pick<PlotSpec, 'functions' | 'vectors' | 'polygons'>): boolean =>
  spec.functions.length > 0 || (spec.vectors?.length ?? 0) > 0 || (spec.polygons?.length ?? 0) > 0

/** Whether a spec is drawn in 3D: any z component, a face or a camera angle. */
export const is3D = (spec: Pick<PlotSpec, 'vectors' | 'points' | 'polygons' | 'view'>): boolean =>
  !!spec.view ||
  (spec.polygons?.length ?? 0) > 0 ||
  (spec.vectors ?? []).some(v => v.z !== undefined || v.fromZ !== undefined) ||
  (spec.points ?? []).some(p => p.z !== undefined)

export const DEFAULT_X_DOMAIN: [number, number] = [-5, 5]

/** At most this many curves; past that a plot stops being readable. */
export const MAX_FUNCTIONS = 5

/** Points and guide lines together; enough for any band-and-point sketch. */
export const MAX_MARKS = 12

/** Sliders under one plot; more than this is a control panel, not a picture. */
export const MAX_PARAMS = 4

/** Arrows in one plot: two vectors, their sum, a projection and a couple more. */
export const MAX_VECTORS = 6

/** Angle marks in one plot. */
export const MAX_ARCS = 3

/** Faces in a 3D plot: enough for the six sides of a box. */
export const MAX_POLYGONS = 6

// --- expressions ------------------------------------------------------------

// Names students write that the evaluator (JS Math based) doesn't know.
const FUNCTION_ALIASES: Record<string, string> = {
  ln: 'log',
  sen: 'sin',
  tg: 'tan',
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  arcsen: 'asin',
  arctg: 'atan',
}

const UNICODE: [RegExp, string][] = [
  [/π/g, 'pi'],
  [/[·×]/g, '*'],
  [/÷/g, '/'],
  [/[−–]/g, '-'],
  [/²/g, '^2'],
  [/³/g, '^3'],
  [/√/g, 'sqrt'],
]

/**
 * Turn what a person (or Claude) writes into what the evaluator accepts:
 * drops a leading `y =` / `f(x) =`, maps ln/arcsin/sen…, and unicode symbols.
 * `e` and `pi` are left as names; the plot supplies them as constants.
 */
export const normalizeExpression = (source: string): string => {
  let s = source.trim()
  for (const [re, to] of UNICODE) s = s.replace(re, to)
  s = s.replace(/^(?:y|[a-zA-Z]\s*\(\s*x\s*\))\s*=\s*/, '')
  s = s.replace(/\b([a-z]+)\s*\(/g, (match, name: string) =>
    name in FUNCTION_ALIASES ? `${FUNCTION_ALIASES[name]}(` : match
  )
  return s
}

const mentions = (expr: string, name: string) => new RegExp(`(^|[^a-zA-Z])${name}([^a-zA-Z]|$)`).test(expr)

/**
 * A sequence, not a function: written in n and not in x, e.g. "(-1)^n/n".
 * Drawn as dots at whole n, since a_n doesn't exist between integers.
 */
export const isSequence = (fn: string): boolean => {
  const expr = normalizeExpression(fn)
  return mentions(expr, 'n') && !mentions(expr, 'x')
}

// --- labels -------------------------------------------------------------------

// LaTeX commands worth turning into a character for text drawn inside the
// SVG, where KaTeX can't render.
const LATEX_SYMBOLS: Record<string, string> = {
  varepsilon: 'ε', epsilon: 'ε', delta: 'δ', Delta: 'Δ', alpha: 'α', beta: 'β',
  gamma: 'γ', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', phi: 'φ',
  omega: 'ω', infty: '∞', pm: '±', cdot: '·', times: '×', le: '≤', leq: '≤',
  ge: '≥', geq: '≥', ne: '≠', neq: '≠', to: '→', approx: '≈', sqrt: '√',
}

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸',
  '9': '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', '/': 'ᐟ', n: 'ⁿ', x: 'ˣ', i: 'ⁱ',
}

const SUBSCRIPT: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈',
  '9': '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', i: 'ᵢ', j: 'ⱼ',
  k: 'ₖ', m: 'ₘ', n: 'ₙ', o: 'ₒ', x: 'ₓ',
}

/** "3/2" -> "³ᐟ²" with SUPERSCRIPT; null when some character has no such form. */
const remap = (s: string, table: Record<string, string>): string | null => {
  const chars = [...s.replace(/\s+/g, '')]
  return chars.length && chars.every(c => c in table) ? chars.map(c => table[c]).join('') : null
}
const toSuperscript = (s: string) => remap(s, SUPERSCRIPT)
const toSubscript = (s: string) => remap(s, SUBSCRIPT)

/**
 * A label as plain text for drawing inside the plot: `$L+\varepsilon$`
 * becomes "L+ε". The legend and title render the original with KaTeX.
 */
export const plainLabel = (label: string): string =>
  label
    .replace(/\$/g, '')
    .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\([a-zA-Z]+)/g, (_, name: string) => LATEX_SYMBOLS[name] ?? name)
    // x^2, x^{-1}, x^(3/2): exponents become superscripts when they can.
    .replace(/\^(?:\{([^{}]*)\}|\(([^()]*)\)|(-?\d+|[a-z]))/g, (m, a?: string, b?: string, c?: string) =>
      toSuperscript(a ?? b ?? c ?? '') ?? m
    )
    // b_n, a_{n+1}: subscripts likewise.
    .replace(/_(?:\{([^{}]*)\}|(\d+|[a-z]))/g, (m, a?: string, b?: string) => toSubscript(a ?? b ?? '') ?? m)
    .replace(/[{}\\]/g, '')
    .trim()

// A trailing "label" (straight or curly quotes) on a function, point or line.
const QUOTED_LABEL = /\s*["“]([^"”]*)["”]\s*$/

const splitLabel = (line: string): [string, string] => {
  const m = QUOTED_LABEL.exec(line)
  return m ? [line.slice(0, m.index).trim(), m[1]!.trim()] : [line, '']
}

const quote = (label?: string) => (label ? ` "${label}"` : '')

// --- numbers in settings ------------------------------------------------------

// Plain numbers plus multiples/fractions of pi: 3, -2.5, pi, -2pi, pi/2, 3pi/4.
const NUMBER = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+)?)\s*\*?\s*(pi|π)?\s*(?:\/\s*(\d+(?:\.\d+)?))?$/i

export const parseNumber = (text: string): number | null => {
  const m = NUMBER.exec(text.trim().replace(/^[−–]/, '-'))
  if (!m) return null
  const [, coef = '', pi, divisor] = m
  const bareSign = coef === '' || coef === '+' || coef === '-'
  // A sign alone only makes sense in front of pi ("-pi").
  if (bareSign && !pi) return null
  const coefficient = coef === '-' ? -1 : bareSign ? 1 : Number(coef)
  const value = (coefficient * (pi ? Math.PI : 1)) / (divisor ? Number(divisor) : 1)
  return Number.isFinite(value) ? value : null
}

const parsePair = (text: string): [number, number] | null => {
  const parts = text.replace(/^[[(]|[\])]$/g, '').split(/\s*(?:,|\.\.|\bto\b|\ba\b)\s*/i)
  if (parts.length !== 2) return null
  const a = parseNumber(parts[0]!)
  const b = parseNumber(parts[1]!)
  return a === null || b === null ? null : [a, b]
}

/** "1, 0, 2" or "(1, 0, 2)" as a 3D point, or null. */
const parseTriple = (text: string): [number, number, number] | null => {
  const parts = text.trim().replace(/^[[(]|[\])]$/g, '').split(',')
  if (parts.length !== 3) return null
  const nums = parts.map(parseNumber)
  return nums.every(n => n !== null) ? (nums as [number, number, number]) : null
}

const parseRange = (text: string): [number, number] | null => {
  const pair = parsePair(text)
  if (!pair || pair[0] === pair[1]) return null
  return pair[0] < pair[1] ? pair : [pair[1], pair[0]]
}

// --- text form ----------------------------------------------------------------

const SLIDER_SETTING = /^(slider|param|parameter|parámetro|parametro|deslizador)\s*[:=]\s*(.+)$/i
// "a = 1, -3..3": the name, its starting value, then the range.
const SLIDER_BODY = /^([a-zA-Z][a-zA-Z0-9]*)\s*=\s*([^,]+),\s*(.+)$/

// Names a parameter can't take: the variables, the constants, the functions.
const RESERVED_NAMES = new Set([
  'x', 'n', 'e', 'pi', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh',
  'sqrt', 'log', 'ln', 'exp', 'abs', 'floor', 'ceil', 'min', 'max',
  ...Object.keys(FUNCTION_ALIASES),
])

/** "a = 1, -3..3 "label"" as a parameter, or null when it doesn't read as one. */
const parseSlider = (text: string): PlotParam | null => {
  const [withMarks, label] = splitLabel(text)
  const [body, marksText] = withMarks.split(SLIDER_MARKS)
  const s = SLIDER_BODY.exec(body ?? '')
  if (!s || RESERVED_NAMES.has(s[1]!.toLowerCase())) return null
  const value = parseNumber(s[2]!)
  const range = parseRange(s[3]!)
  if (value === null || !range) return null
  const start = Math.min(range[1], Math.max(range[0], value))
  const marks = parseMarks(marksText, range)
  return { name: s[1]!, value: start, min: range[0], max: range[1], ...(marks && { marks }), ...(label && { label }) }
}

// "slider: t = 60, 0..180 marks 0, 90, 180": values worth stopping at.
const SLIDER_MARKS = /\s+(?:marks|marcas)\s+/i

/** The marks inside the range, sorted; null when there are none. */
const parseMarks = (text: string | undefined, [lo, hi]: [number, number]): number[] | null => {
  if (!text) return null
  const marks = text
    .split(',')
    .map(parseNumber)
    .filter((n): n is number => n !== null && n >= lo && n <= hi)
    .sort((a, b) => a - b)
  return marks.length ? [...new Set(marks)] : null
}

const applySlider = (spec: PlotSpec, line: string): boolean => {
  const m = SLIDER_SETTING.exec(line)
  if (!m) return false
  // A malformed or extra slider line is still a slider line: dropped, never
  // read as a function.
  const param = parseSlider(m[2]!)
  const params = (spec.params ??= [])
  if (param && params.length < MAX_PARAMS && !params.some(p => p.name === param.name)) params.push(param)
  if (!params.length) delete spec.params
  return true
}

const RANGE_SETTING = /^(x|y|area|área)\s*[:=]\s*(.+)$/i
const MARK_SETTING = /^(point|punto|vline|hline)\s*[:=]\s*(.+)$/i
const TITLE_SETTING = /^(title|título|titulo)\s*[:=]\s*(.+)$/i
const TANGENT = /^(tangent|tangente)$/i

const RANGE_KEYS = { x: 'xDomain', y: 'yDomain', area: 'area', área: 'area' } as const

const applyRange = (spec: PlotSpec, line: string): boolean => {
  const m = RANGE_SETTING.exec(line)
  // "y: 2x" matches the shape but isn't a range: the caller keeps it as a function.
  const range = m ? parseRange(m[2]!) : null
  if (!range) return false
  spec[RANGE_KEYS[m![1]!.toLowerCase() as keyof typeof RANGE_KEYS]] = range
  return true
}

/** "1, 2" or, in 3D, "1, 2, 3" as a point without its label. */
const parsePoint = (text: string): PlotPoint | null => {
  const triple = parseTriple(text)
  if (triple) return { x: triple[0], y: triple[1], z: triple[2] }
  const pair = parsePair(text)
  return pair && { x: pair[0], y: pair[1] }
}

const markCount = (spec: PlotSpec) => (spec.points?.length ?? 0) + (spec.lines?.length ?? 0)

const applyMark = (spec: PlotSpec, line: string): boolean => {
  const m = MARK_SETTING.exec(line)
  if (!m) return false
  const kind = m[1]!.toLowerCase()
  const [body, label] = splitLabel(m[2]!)
  if (markCount(spec) >= MAX_MARKS) return true

  if (kind === 'point' || kind === 'punto') {
    const point = parsePoint(body)
    if (point) (spec.points ??= []).push({ ...point, ...(label && { label }) })
    return true
  }
  const at = parseNumber(body)
  if (at !== null) (spec.lines ??= []).push({ axis: kind === 'vline' ? 'x' : 'y', at, ...(label && { label }) })
  return true
}

// A segment is written like a vector but drawn dashed with no head: a helper
// line (a light ray, the copies that close a parallelogram), not a vector.
const VECTOR_SETTING = /^(vector|vec|segment|segmento)\s*[:=]\s*(.+)$/i
const VECTOR_FROM = /\s+(?:from|desde)\s+/i

/** Split on commas outside parentheses, so "max(a, b), 2" is two parts. */
const splitTopLevel = (text: string): string[] => {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(start, i))
      start = i + 1
    }
  }
  parts.push(text.slice(start))
  return parts.map(p => p.trim())
}

/** "(2, -1)" -> "2, -1", but only when the brackets wrap the whole pair: not "sin(t), cos(t)". */
const unwrap = (text: string): string => {
  const t = text.trim()
  if (!/^[([]/.test(t) || !/[)\]]$/.test(t)) return t
  let depth = 0
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(' || t[i] === '[') depth++
    else if (t[i] === ')' || t[i] === ']') depth--
    if (depth === 0 && i < t.length - 1) return t // the first bracket closes early
  }
  return t.slice(1, -1)
}

/** "3*cos(t), 2" (or with a third, z, component) as component expressions, or null. */
const parseComponents = (text: string): string[] | null => {
  const parts = splitTopLevel(unwrap(text))
  return (parts.length === 2 || parts.length === 3) && parts.every(Boolean) ? parts : null
}

const applyVector = (spec: PlotSpec, line: string): boolean => {
  const m = VECTOR_SETTING.exec(line)
  if (!m) return false
  // Like a slider, a malformed vector line is still dropped, not read as a function.
  const [body, label] = splitLabel(m[2]!)
  const [tipText, fromText] = body.split(VECTOR_FROM)
  const tip = parseComponents(tipText ?? '')
  const from = fromText === undefined ? null : parseComponents(fromText)
  const vectors = (spec.vectors ??= [])
  if (tip && (fromText === undefined || from) && vectors.length < MAX_VECTORS) {
    const v = vectorOf(tip, from, label)
    if (/^(segment|segmento)$/i.test(m[1]!)) v.dashed = true
    vectors.push(v)
  }
  if (!vectors.length) delete spec.vectors
  return true
}

/** A vector from parsed components; z and fromZ only when given. */
const vectorOf = (tip: string[], from: string[] | null, label: string): PlotVector => {
  const v: PlotVector = { x: tip[0]!, y: tip[1]! }
  if (tip[2] !== undefined) v.z = tip[2]
  if (from) Object.assign(v, { fromX: from[0], fromY: from[1] }, from[2] === undefined ? {} : { fromZ: from[2] })
  if (label) v.label = label
  return v
}

const POLYGON_SETTING = /^(polygon|polígono|poligono|face)\s*[:=]\s*(.+)$/i

/** "0,0,0; 3,1,0; 4,3.5,0" (a missing z is 0) as a face, if it has 3+ corners. */
const applyPolygon = (spec: PlotSpec, line: string): boolean => {
  const m = POLYGON_SETTING.exec(line)
  if (!m) return false
  const [body, label] = splitLabel(m[2]!)
  const corners = body.split(';').map(c => parseTriple(c) ?? parsePair(c))
  const polygons = (spec.polygons ??= [])
  if (corners.length >= 3 && corners.every(Boolean) && polygons.length < MAX_POLYGONS) {
    const points = corners.map(c => [c![0], c![1], c![2] ?? 0] as [number, number, number])
    polygons.push({ points, ...(label && { label }) })
  }
  if (!polygons.length) delete spec.polygons
  return true
}

const ARC_SETTING = /^(arc|arco|angle|ángulo|angulo)\s*[:=]\s*(.+)$/i
const ARC_AT = /\s+(?:at|en)\s+/i

/** "arc: 0, t*pi/180 at 2, 0 "θ"": an angle mark from one angle to another. */
const applyArc = (spec: PlotSpec, line: string): boolean => {
  const m = ARC_SETTING.exec(line)
  if (!m) return false
  const [body, label] = splitLabel(m[2]!)
  const [anglesText, atText] = body.split(ARC_AT)
  const angles = splitTopLevel(unwrap(anglesText ?? ''))
  const at = atText === undefined ? null : parsePair(atText)
  const arcs = (spec.arcs ??= [])
  if (angles.length === 2 && angles.every(Boolean) && (atText === undefined || at) && arcs.length < MAX_ARCS) {
    arcs.push({ from: angles[0]!, to: angles[1]!, ...(at && { atX: at[0], atY: at[1] }), ...(label && { label }) })
  }
  if (!arcs.length) delete spec.arcs
  return true
}

const VIEW_SETTING = /^(view|vista|camera|cámara)\s*[:=]\s*(.+)$/i

/** "view: 35, 20": the 3D camera's azimuth and elevation, in degrees. */
const applyView = (spec: PlotSpec, line: string): boolean => {
  const m = VIEW_SETTING.exec(line)
  if (!m) return false
  const pair = parsePair(m[2]!)
  if (pair) spec.view = [pair[0], Math.max(-89, Math.min(89, pair[1]))]
  return true
}

/** Apply one setting line to the spec; false when the line isn't a setting. */
const applySetting = (spec: PlotSpec, line: string): boolean => {
  if (TANGENT.test(line)) {
    spec.tangent = true
    return true
  }
  const title = TITLE_SETTING.exec(line)
  if (title) {
    spec.title = title[2]!.trim()
    return true
  }
  return (
    applyRange(spec, line) ||
    applyMark(spec, line) ||
    applySlider(spec, line) ||
    applyVector(spec, line) ||
    applyPolygon(spec, line) ||
    applyArc(spec, line) ||
    applyView(spec, line)
  )
}

const addFunction = (spec: PlotSpec, line: string) => {
  if (spec.functions.length >= MAX_FUNCTIONS) return
  const [body, label] = splitLabel(line)
  const fn = body.replace(/^(?:y|[a-zA-Z]\s*\(\s*x\s*\))\s*[:=]\s*/, '')
  if (!fn) return
  spec.functions.push(fn)
  if (label) {
    spec.labels ??= []
    spec.labels[spec.functions.length - 1] = label
  }
}

/** Read a ```plot block's body. Returns null when it has nothing to draw. */
export const parsePlotSpec = (text: string): PlotSpec | null => {
  const spec: PlotSpec = { functions: [] }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || applySetting(spec, line)) continue
    addFunction(spec, line)
  }
  if (!hasPlotContent(spec)) return null
  // Labels are set by index, so fill the holes left by unnamed functions.
  if (spec.labels) spec.labels = spec.functions.map((_, i) => spec.labels![i] ?? '')
  return spec
}

/** A number as a person would write it: pi multiples as "-2pi" or "pi/2". */
export const formatNumber = (n: number): string => {
  for (const d of [1, 2, 3, 4, 6]) {
    const k = (n * d) / Math.PI
    if (Math.abs(k - Math.round(k)) < 1e-9 && Math.round(k) !== 0) {
      const c = Math.round(k)
      const head = c === 1 ? '' : c === -1 ? '-' : String(c)
      return `${head}pi${d === 1 ? '' : `/${d}`}`
    }
  }
  return String(Math.round(n * 1e6) / 1e6)
}

const formatRange = ([lo, hi]: [number, number]) => `${formatNumber(lo)}, ${formatNumber(hi)}`

/** One function line, with its label if it has one. */
export const functionLine = (fn: string, label?: string) => `y = ${fn}${quote(label)}`

/** The point/vline/hline lines of a spec, one per mark. */
export const markLines = (spec: Pick<PlotSpec, 'points' | 'lines'>): string[] => [
  ...(spec.points ?? []).map(p => {
    const z = p.z === undefined ? '' : `, ${formatNumber(p.z)}`
    return `point: ${formatNumber(p.x)}, ${formatNumber(p.y)}${z}${quote(p.label)}`
  }),
  ...(spec.lines ?? []).map(l => `${l.axis === 'x' ? 'vline' : 'hline'}: ${formatNumber(l.at)}${quote(l.label)}`),
]

/** The slider lines of a spec, one per parameter. */
export const sliderLines = (spec: Pick<PlotSpec, 'params'>): string[] =>
  (spec.params ?? []).map(
    p => {
      const marks = p.marks?.length ? ` marks ${p.marks.map(formatNumber).join(', ')}` : ''
      return `slider: ${p.name} = ${formatNumber(p.value)}, ${formatNumber(p.min)}..${formatNumber(p.max)}${marks}${quote(p.label)}`
    }
  )

/** The vector lines of a spec, one per arrow. */
export const vectorLines = (spec: Pick<PlotSpec, 'vectors'>): string[] =>
  (spec.vectors ?? []).map(v => {
    const fromZ = v.fromZ === undefined ? '' : `, ${v.fromZ}`
    const from = v.fromX !== undefined && v.fromY !== undefined ? ` from ${v.fromX}, ${v.fromY}${fromZ}` : ''
    const z = v.z === undefined ? '' : `, ${v.z}`
    return `${v.dashed ? 'segment' : 'vector'}: ${v.x}, ${v.y}${z}${from}${quote(v.label)}`
  })

/** The arc, polygon and view lines of a spec. */
export const spaceLines = (spec: Pick<PlotSpec, 'arcs' | 'polygons' | 'view'>): string[] => [
  ...(spec.arcs ?? []).map(a => {
    const at = a.atX !== undefined && a.atY !== undefined ? ` at ${formatNumber(a.atX)}, ${formatNumber(a.atY)}` : ''
    return `arc: ${a.from}, ${a.to}${at}${quote(a.label)}`
  }),
  ...(spec.polygons ?? []).map(
    p => `polygon: ${p.points.map(c => c.map(formatNumber).join(', ')).join('; ')}${quote(p.label)}`
  ),
  ...(spec.view ? [`view: ${formatNumber(spec.view[0])}, ${formatNumber(spec.view[1])}`] : []),
]

/** The ```plot block body for a spec; parsePlotSpec reads it back unchanged. */
export const plotSpecToText = (spec: PlotSpec): string => {
  const lines: string[] = []
  if (spec.title) lines.push(`title: ${spec.title}`)
  spec.functions.forEach((fn, i) => lines.push(functionLine(fn, spec.labels?.[i])))
  lines.push(...vectorLines(spec))
  lines.push(...spaceLines(spec))
  lines.push(...markLines(spec))
  lines.push(...sliderLines(spec))
  if (spec.xDomain) lines.push(`x: ${formatRange(spec.xDomain)}`)
  if (spec.yDomain) lines.push(`y: ${formatRange(spec.yDomain)}`)
  if (spec.tangent) lines.push('tangent')
  if (spec.area) lines.push(`area: ${formatRange(spec.area)}`)
  return lines.join('\n')
}
