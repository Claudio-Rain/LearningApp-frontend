import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'

// Paragraphs already take their direction from their own text
// (`unicode-bidi: plaintext` in richContent.scss), but a list or a table is
// laid out by its container: a Persian list kept its numbers on the left and a
// Persian table its first column on the left. This gives each list and table
// a `dir` from its first letter, so the markers and columns follow the language.

const CONTAINERS = new Set(['bulletList', 'orderedList', 'taskList', 'table'])
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
const LETTER = /\p{L}/u

/** 'rtl' or 'ltr' from the first letter of the node's prose; null if it has none. */
const directionOf = (node: PMNode): 'rtl' | 'ltr' | null => {
  let dir: 'rtl' | 'ltr' | null = null
  node.descendants(child => {
    if (dir) return false
    // Formulas and code are always left-to-right; they don't decide.
    if (/math|code/i.test(child.type.name)) return false
    if (child.isText) {
      const letter = child.text?.match(LETTER)?.[0]
      if (letter) dir = RTL_LETTER.test(letter) ? 'rtl' : 'ltr'
    }
    return true
  })
  return dir
}

// A display formula is always left-to-right, so it can't take a side from its
// own letters: it follows the prose before it. Under Persian text it sits on
// the right (`data-side`, styled in richContent.scss), like the lines around it.
// Only the alignment changes; `dir` would also flip which end a long formula
// scrolls from.
const decorate = (doc: PMNode) => {
  const decorations: Decoration[] = []
  let lastProse: 'rtl' | 'ltr' | null = null
  doc.descendants((node, pos) => {
    if (node.type.name === 'mathBlock') {
      if (lastProse === 'rtl') decorations.push(Decoration.node(pos, pos + node.nodeSize, { 'data-side': 'rtl' }))
      return false
    }
    if (node.isTextblock && !/code/i.test(node.type.name)) {
      lastProse = directionOf(node) ?? lastProse
      return false
    }
    if (!CONTAINERS.has(node.type.name)) return true
    const dir = directionOf(node)
    if (dir) decorations.push(Decoration.node(pos, pos + node.nodeSize, { dir }))
    // Lists can nest a list in the other language; tables are decided whole.
    return node.type.name !== 'table'
  })
  return DecorationSet.create(doc, decorations)
}

export const BlockDirection = Extension.create({
  name: 'blockDirection',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('blockDirection'),
        state: {
          init: (_, state) => decorate(state.doc),
          apply: (tr, old) => (tr.docChanged ? decorate(tr.doc) : old),
        },
        props: {
          decorations(state) {
            return this.getState(state)
          },
        },
      }),
    ]
  },
})
