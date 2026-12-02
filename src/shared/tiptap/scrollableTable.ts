import Table, { TableView } from '@tiptap/extension-table'

// Tiptap wraps a table in its scrolling `.tableWrapper` only while column
// resizing is on, i.e. only in an editable editor. Read-only, a table wider
// than the column (columns resized wider on a big screen, or formulas that
// don't wrap) ran off the side with no way to see the rest; a Persian table
// lost its first columns, on the right. This gives every table that wrapper,
// so a wide one scrolls sideways. Its `dir` (BlockDirection) lands on the
// wrapper, so an RTL table starts scrolled to its first column.
export const ScrollableTable = Table.extend({
  addNodeView() {
    // The same TableView column resizing uses, so editing is unchanged.
    const cellMinWidth = this.options.cellMinWidth
    return ({ node }) => new TableView(node, cellMinWidth)
  }
})
