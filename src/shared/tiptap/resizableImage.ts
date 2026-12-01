import Image from '@tiptap/extension-image'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import ResizableImageView from '../components/ResizableImageView.vue'

/**
 * An image whose width can be set: dragged by a handle on its right edge, or
 * picked from a few sizes, while editing. Stored as a percentage of the
 * column (`width: '50%'`), so it scales with the screen. No width = the
 * default size: the image's own, up to a comfortable maximum.
 */
export const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: el => el.getAttribute('data-width') || el.style.width || null,
        renderHTML: attrs => (attrs.width ? { 'data-width': attrs.width, style: `width: ${attrs.width}` } : {}),
      },
    }
  },

  addNodeView() {
    return VueNodeViewRenderer(ResizableImageView)
  },
})
