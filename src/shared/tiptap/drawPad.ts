// Marks a card that gets a canvas in Study, to write the answer by hand (finger or
// mouse) before turning it: one block atom, `drawPad`, with no attributes. Hidden
// everywhere else; nothing drawn is saved (pilot 2026-12-09: Persian 4.1-4.2,
// short words to learn to write). DrawPad.vue is the canvas.

import { Node, VueNodeViewRenderer, mergeAttributes } from '@tiptap/vue-3'
import DrawPadNode from '../components/DrawPadNode.vue'

export const DrawPad = Node.create({
  name: 'drawPad',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML: () => [{ tag: 'div[data-type="draw-pad"]' }],

  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'draw-pad' })],

  renderText: () => '',

  addNodeView: () => VueNodeViewRenderer(DrawPadNode),
})
