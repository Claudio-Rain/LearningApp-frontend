<template>
  <!-- A typed sheet to work an answer out line by line: each line is a MathLive field
       that formats as you type (/ a fraction, sqrt √, int ∫, x2 x² or H2 H₂).
       Enter starts the next line, Backspace on an empty one joins it back, ↑/↓ move
       between lines. Nothing is saved; keyed by card, the next one starts blank. -->
  <div class="msheet" data-no-swipe @click.stop>
    <div class="msheet__lines">
      <div v-for="(line, i) in lines" :key="line.id" class="msheet__line">
        <span class="msheet__num">{{ i + 1 }}</span>
        <math-field
          :ref="(el: unknown) => setField(line.id, el as MathfieldElement | null)"
          class="msheet__field"
          @mount="configure($event.target as MathfieldElement)"
          @keydown.capture="onKey($event, i)"
          @move-out="onMoveOut($event, i)"
          @focusin="useKeyboard"
          @change="onChange(i)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { MathfieldElement } from 'mathlive'
import type { InlineShortcutDefinitions } from 'mathlive'
import { keyboardLayouts } from './mathKeyboard'

const props = defineProps<{ mode: 'math' | 'chem' }>()

// Fonts are copied to public/mathlive/fonts (Vite does not bundle them from the
// package); no key-click sounds.
MathfieldElement.fontsDirectory = '/mathlive/fonts'
MathfieldElement.soundsDirectory = null

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

/** A letter then a digit: a power in math (x2 → x², digits 2-9, so x1 stays a
 *  name), a count in chemistry (H2 → H₂). Ctrl+Z undoes one. */
const digitShortcuts = (mode: 'math' | 'chem'): InlineShortcutDefinitions => {
  const out: InlineShortcutDefinitions = {}
  const digits = mode === 'chem' ? '123456789' : '23456789'
  for (const l of LETTERS)
    for (const d of digits) out[l + d] = mode === 'chem' ? `${l}_{${d}}` : `${l}^{${d}}`
  return out
}

// The on-screen keyboard is one for the whole page: set ours each time a line
// of this sheet takes the focus.
const useKeyboard = () => {
  window.mathVirtualKeyboard.layouts = keyboardLayouts(props.mode)
}

let nextId = 0
const lines = ref([{ id: nextId++ }])
const fields = new Map<number, MathfieldElement>()

// Options only take once the field is in the page: MathLive fires `mount` then.
const configure = (mf: MathfieldElement) => {
  if (mf.dataset.ready) return
  mf.dataset.ready = '1'
  useKeyboard()
  mf.inlineShortcuts = { ...mf.inlineShortcuts, ...digitShortcuts(props.mode), '->': '\\rightarrow', '<->': '\\rightleftharpoons' }
  mf.smartSuperscript = true
  mf.menuItems = []
  if (props.mode === 'chem') mf.letterShapeStyle = 'upright'
}

const setField = (id: number, el: MathfieldElement | null) => {
  if (el) fields.set(id, el)
  else fields.delete(id)
}

/** Keys typed while the focus moves to a new line (it takes ~50 ms to mount):
 *  held here and typed into it once it has the focus. */
let moving = false
let held = ''

const focusLine = async (i: number, at: 'start' | 'end' = 'end') => {
  moving = true
  await nextTick()
  const mf = fields.get(lines.value[i]!.id)
  if (!mf) return void (moving = false)
  // A line just added is not mounted yet, and focus() before that is lost (the
  // next keys landed on the line above).
  if (!mf.dataset.ready) await new Promise(r => mf.addEventListener('mount', r, { once: true }))
  // MathLive takes the focus a frame or two later (its own hasFocus() already
  // says yes): until then keys still go to the line before, so wait (≤ 300 ms).
  mf.focus()
  for (let t = 0; document.activeElement !== mf && t < 20; t++) {
    await new Promise(r => setTimeout(r, 15))
    mf.focus()
  }
  mf.position = at === 'start' ? 0 : mf.lastOffset
  moving = false
  for (const c of held) mf.executeCommand(['typedText', c, { simulateKeystroke: true }])
  held = ''
}

const newLine = (i: number) => {
  lines.value.splice(i + 1, 0, { id: nextId++ })
  focusLine(i + 1, 'start')
}

// The on-screen ↵ commits the field, which fires `change` (as leaving a changed
// field does too, so only while the keyboard is up).
const onChange = (i: number) => {
  if (window.mathVirtualKeyboard.visible && !moving) newLine(i)
}

const onKey = (e: KeyboardEvent, i: number) => {
  const mf = fields.get(lines.value[i]!.id)!
  if (moving) {
    e.preventDefault()
    e.stopPropagation()
    if (e.key.length === 1) held += e.key
  } else if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    newLine(i)
  } else if (e.key === 'Backspace' && i > 0 && !mf.value) {
    e.preventDefault()
    e.stopPropagation()
    lines.value.splice(i, 1)
    focusLine(i - 1)
  }
}

const onMoveOut = (e: Event, i: number) => {
  const dir = (e as CustomEvent<{ direction: string }>).detail.direction
  if ((dir === 'upward' || dir === 'backward') && i > 0) {
    e.preventDefault()
    focusLine(i - 1)
  } else if ((dir === 'downward' || dir === 'forward') && i < lines.value.length - 1) {
    e.preventDefault()
    focusLine(i + 1, 'start')
  }
}

// On a computer, typing starts right away; a phone waits for a tap (focusing
// would pop the keyboard up over the card).
onMounted(() => {
  if (window.matchMedia('(pointer: fine)').matches) focusLine(0)
})
</script>

<style scoped>
.msheet {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
}

.msheet__lines {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 10px 14px 4px 6px;
}

.msheet__line {
  display: flex;
  align-items: center;
  gap: 8px;
  border-bottom: 1px solid rgba(122, 162, 247, 0.12);
}

.msheet__num {
  width: 20px;
  text-align: right;
  font-size: 0.75rem;
  color: rgba(122, 162, 247, 0.55);
  flex-shrink: 0;
}

.msheet__field {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  font-size: 1.35rem;
  background: transparent;
  border: none;
  outline: none;
  color: rgba(var(--v-theme-on-surface), 0.92);
  --caret-color: #7aa2f7;
  --selection-background-color: rgba(122, 162, 247, 0.28);
  --contains-highlight-background-color: rgba(122, 162, 247, 0.08);
  --placeholder-color: rgba(122, 162, 247, 0.5);
}

.msheet__field::part(menu-toggle) {
  display: none;
}

.msheet__field::part(virtual-keyboard-toggle) {
  color: rgba(122, 162, 247, 0.7);
}

</style>
