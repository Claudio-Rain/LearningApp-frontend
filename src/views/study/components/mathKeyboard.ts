// The on-screen keyboard of the Study math sheet (MathSheet.vue). MathLive's own
// layouts were hard to use (2026-12-18: "no sé dónde está la f"): letters hidden
// a layer away, symbols nobody needs first. One layer per subject with what a
// calculus or chemistry line is written with, each key one tap and labelled as it
// looks; every other letter is one tab away in "abc". ↵ starts the next line
// (MathSheet takes the field's `change` while the keyboard is up as that).

import type { VirtualKeyboardLayout, VirtualKeyboardKeycap } from 'mathlive'

type Key = string | Partial<VirtualKeyboardKeycap>

/** A key that inserts `insert` (#@ = what is before the caret, #? / #0 = a box to fill). */
const k = (label: string, insert: string, extra: Partial<VirtualKeyboardKeycap> = {}): Key => ({
  label,
  insert,
  ...extra,
})
const letter = (l: string): Key => ({ latex: l })
const small = { class: 'small' }

const CALC: VirtualKeyboardLayout = {
  label: 'f(x)',
  tooltip: 'Calculus',
  rows: [
    ['x', 'y', 't', 'f', 'g', 'a', 'b', 'n', 'e', '\\pi', '\\infty'].map(letter),
    [
      ...['7', '8', '9'].map(letter),
      k('a⁄b', '\\frac{#@}{#?}'),
      letter('('),
      letter(')'),
      k('□²', '#@^{2}'),
      k('□ⁿ', '#@^{#?}'),
      k('√', '\\sqrt{#0}'),
      k('dx', '\\,dx', small),
      '[backspace]',
    ],
    [
      ...['4', '5', '6'].map(letter),
      k('×', '\\times'),
      letter('-'),
      letter('+'),
      letter('='),
      k('′', '^{\\prime}'),
      k('d/dx', '\\frac{d}{dx}', small),
      k('∫', '\\int', { variants: [{ label: '∫ₐᵇ', insert: '\\int_{#?}^{#?}' }] }),
      k('lim', '\\lim_{#?\\to#?}', small),
    ],
    [
      ...['1', '2', '3', '0'].map(letter),
      letter('.'),
      letter(','),
      k('sin', '\\sin', small),
      k('cos', '\\cos', small),
      k('ln', '\\ln', small),
      '[left]',
      '[right]',
      '[return]',
    ],
  ],
}

const CHEM: VirtualKeyboardLayout = {
  label: 'H₂O',
  tooltip: 'Chemistry',
  rows: [
    ['H', 'C', 'N', 'O', 'S', 'P', 'Cl', 'Na', 'K', 'Fe', 'Cu'].map(e => k(e, `\\mathrm{${e}}`)),
    [
      ...['7', '8', '9'].map(letter),
      k('□₂', '#@_{2}'),
      k('□₃', '#@_{3}'),
      k('□⁺', '#@^{#?}'),
      letter('('),
      letter(')'),
      k('→', '\\rightarrow'),
      k('⇌', '\\rightleftharpoons'),
      letter('+'),
      '[backspace]',
    ],
    [
      ...['4', '5', '6', '1', '2', '3', '0'].map(letter),
      letter('.'),
      letter('='),
      '[left]',
      '[right]',
      '[return]',
    ],
  ],
}

export const keyboardLayouts = (mode: 'math' | 'chem'): (VirtualKeyboardLayout | 'alphabetic' | 'greek')[] => [
  mode === 'chem' ? CHEM : CALC,
  'alphabetic',
  'greek',
]
