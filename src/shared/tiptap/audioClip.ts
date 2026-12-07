// A card's spoken version: one block atom, `audioClip`, holding an mp3 as a data
// URI (so it plays offline, like the cards' SVG pictures). The content tools make
// them (LearningApp-backend/tools/content/audio.mjs); AudioClipNode.vue plays it,
// and the collection's Listen bar plays them all in a row.

import { Node, VueNodeViewRenderer, mergeAttributes } from '@tiptap/vue-3'
import AudioClipNode from '../components/AudioClipNode.vue'

export const AudioClip = Node.create({
  name: 'audioClip',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes: () => ({
    src: {
      default: '',
      parseHTML: (el: HTMLElement) => el.getAttribute('data-src') ?? '',
      renderHTML: (attrs: Record<string, unknown>) => ({ 'data-src': attrs.src ?? '' }),
    },
  }),

  parseHTML: () => [{ tag: 'div[data-type="audio-clip"]' }],

  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'audio-clip' })],

  renderText: () => '',

  addNodeView: () => VueNodeViewRenderer(AudioClipNode),
})
