import type { JSONContent } from '@tiptap/vue-3'

type Marks = NonNullable<JSONContent['marks']>
type Mark = Marks[number]

// Tags that always mean one mark.
const MARK_BY_TAG: Record<string, string> = {
  strong: 'bold',
  b: 'bold',
  em: 'italic',
  i: 'italic',
  u: 'underline',
  code: 'code'
}

const markOf = (el: Element): Mark | null => {
  const tag = el.tagName?.toLowerCase()
  if (MARK_BY_TAG[tag]) return { type: MARK_BY_TAG[tag] }
  if (tag === 'mark' || tag === 'span') {
    const html = el as HTMLElement
    return html.style.backgroundColor || html.className?.includes('highlight') ? { type: 'highlight' } : null
  }
  if (tag === 'a') {
    const href = (el as HTMLAnchorElement).href
    return href ? { type: 'link', attrs: { href } } : null
  }
  return null
}

// The marks of an element and every element around it, innermost first.
function parseTextMarks(element: Element): JSONContent['marks'] {
  const marks: Marks = []
  for (let current: Element | null = element; current && current !== document.body; current = current.parentElement) {
    const mark = markOf(current)
    if (mark) marks.push(mark)
  }
  return marks.length > 0 ? marks : undefined
}

const paragraphOf = (element: HTMLElement): JSONContent => ({ type: 'paragraph', content: parseContent(element) })

const headingOf = (element: HTMLElement, tag: string): JSONContent => ({
  type: 'heading',
  attrs: { level: parseInt(tag[1] || '1') as 1 | 2 | 3 | 4 | 5 | 6 },
  content: parseContent(element)
})

const codeBlockOf = (element: HTMLElement): JSONContent => ({
  type: 'codeBlock',
  attrs: { language: element.className?.match(/language-(\w+)/)?.[1] || 'plaintext' },
  content: [{ type: 'text', text: element.textContent || '' }]
})

const tableOf = (element: HTMLElement): JSONContent => {
  const table = element as unknown as HTMLTableElement
  return {
    type: 'table',
    content: [...table.rows].map(row => ({
      type: 'tableRow',
      content: [...row.cells].map(cell => ({
        type: row === table.rows[0] || cell.tagName === 'TH' ? 'tableHeader' : 'tableCell',
        attrs: { colspan: cell.colSpan, rowspan: cell.rowSpan, colwidth: null },
        content: [paragraphOf(cell)]
      }))
    }))
  }
}

const listOf = (element: HTMLElement, tag: string): JSONContent => ({
  type: tag === 'ol' ? 'orderedList' : 'bulletList',
  content: [...element.querySelectorAll<HTMLElement>(':scope > li')].map(li => ({
    type: 'listItem',
    content: [paragraphOf(li)]
  }))
})

const blockquoteOf = (element: HTMLElement): JSONContent => ({ type: 'blockquote', content: parseContent(element) })

// Block tags and the node each becomes; inline tags become a paragraph of their text.
const NODE_BY_TAG: Record<string, (element: HTMLElement, tag: string) => JSONContent> = {
  ...Object.fromEntries(['p', 'div', 'span', 'strong', 'em', 'b', 'i', 'u', 'mark'].map(t => [t, paragraphOf])),
  ...Object.fromEntries(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(t => [t, headingOf])),
  pre: codeBlockOf,
  code: codeBlockOf,
  table: tableOf,
  ul: listOf,
  ol: listOf,
  blockquote: blockquoteOf,
  hr: () => ({ type: 'horizontalRule' }),
  br: () => ({ type: 'paragraph' })
}

function parseElement(element: HTMLElement): JSONContent | null {
  if (!element.children.length && !element.textContent?.trim()) return null
  const tag = element.tagName?.toLowerCase()
  const toNode = NODE_BY_TAG[tag]
  if (toNode) return toNode(element, tag)
  // An unknown element: keep whatever content it has.
  const content = parseContent(element)
  return content.length > 0 ? { type: 'paragraph', content } : null
}

// A text node, or an element holding only text, becomes marked text; any
// other element is parsed as a node of its own.
function parseChild(node: ChildNode): JSONContent | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.trim()
    return text ? { type: 'text', text } : null
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null
  const el = node as HTMLElement
  const text = el.textContent?.trim()
  if (!el.children.length && text) return { type: 'text', text, marks: parseTextMarks(el) }
  return parseElement(el)
}

function parseContent(element: HTMLElement): JSONContent[] {
  return [...element.childNodes].map(parseChild).filter((n): n is JSONContent => n !== null)
}

export function htmlToTiptap(html: string): JSONContent {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const nodes = [...doc.body.children]
    .map(child => parseElement(child as HTMLElement))
    .filter((n): n is JSONContent => n !== null)
  return {
    type: 'doc',
    content: nodes.length > 0 ? nodes : [{ type: 'paragraph', content: [{ type: 'text', text: html }] }]
  }
}

export function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return doc.body.textContent || ''
}
