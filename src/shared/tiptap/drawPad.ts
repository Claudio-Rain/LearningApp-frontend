// Marks a card that gets a pad in Study, to work the answer out before turning it:
// one block atom, `drawPad`. Hidden everywhere else; nothing written is saved
// (pilot 2026-12-09: Persian 4.1-4.2, short words to learn to write).
// `mode` picks the pad: 'draw' (default) a canvas only (DrawPad.vue); 'math' and
// 'chem' a typed sheet whose lines format as you type, plus the canvas behind a
// Type/Draw switch (WorkPad.vue). 'math' turns x2 into x², 'chem' H2 into H₂.

import { Node, VueNodeViewRenderer, mergeAttributes } from '@tiptap/vue-3'
import DrawPadNode from './views/DrawPadNode.vue'

export type PadMode = 'draw' | 'math' | 'chem'

export const DrawPad = Node.create({
  name: 'drawPad',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes: () => ({
    mode: {
      default: 'draw',
      parseHTML: el => el.getAttribute('data-mode') || 'draw',
      renderHTML: attrs => (attrs.mode && attrs.mode !== 'draw' ? { 'data-mode': attrs.mode } : {}),
    },
  }),

  parseHTML: () => [{ tag: 'div[data-type="draw-pad"]' }],

  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'draw-pad' })],

  renderText: () => '',

  addNodeView: () => VueNodeViewRenderer(DrawPadNode),
})
