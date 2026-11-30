// System-prompt construction: how the collection is described to the model,
// and (for small collections) how every item's full content is embedded.

import { extractText } from '../claude'
import { ANSWER_SHAPE_GUIDE, RICH_FORMAT_GUIDE } from '../claude/format'
import { ITEM_LABEL_DEFS, ITEM_LABEL_KINDS, LABEL_LEVELS, labelText } from '../itemLabels'
import type { AssistantItem, CollectionRef } from './types'

// How the two label scales are explained to the model. Generated from the
// vocabulary so the prompt, the tool enum and the UI can never disagree about
// what the rungs are called.
const labelRules = (): string =>
  ITEM_LABEL_KINDS.map((kind) => {
    const def = ITEM_LABEL_DEFS[kind]
    const ladder = LABEL_LEVELS.map((level) => `${level} ${def.levels[level].label}`).join(', ')
    return `- ${def.title}: ${def.description} Levels: ${ladder}. Unlabeled items show as null.`
  }).join('\n')

// When a collection's full text fits under this budget we embed every item
// (id + title + full content) straight into the system prompt instead of making
// the model fetch previews through tools. That grounds it from the first token —
// the same way the single-card assistants work — so summaries and "hardest
// question" style reasoning see real content, not 200-char snippets. Roughly a
// character proxy for tokens (~4 chars/token → ~12k tokens), well within budget.
export const MAX_EMBED_CHARS = 48_000

// Rough output cost of proposing one edit: a 36-char UUID tokenizes to about
// 20, title and body land near a token per 4 characters, and the JSON wrapper
// adds a few. The body the model writes tracks the one it replaces, so the
// current card is the estimate — padded, since a rewrite usually comes back
// longer than the original.
const REWRITE_GROWTH = 1.5

const editTokens = (item: AssistantItem): number =>
  30 + Math.ceil(((item.title.length + extractText(item.content).length) / 4) * REWRITE_GROWTH)

/**
 * The largest number of edits that is safe to ask for in one message, given
 * `outputBudget` tokens of room. There is no fixed cap: a batch is limited only
 * by what fits, so short collections go in a single message and long ones split
 * only as far as they must. Every extra message re-sends the whole prompt, so
 * splitting further than necessary costs real money.
 *
 * Counts the largest items first, so the answer holds whichever items the model
 * actually picks — not just an average-sized batch.
 */
export const maxProposalsPerMessage = (
  items: AssistantItem[],
  outputBudget: number,
): number => {
  // Leave the model room to write its reply alongside the proposal.
  const budget = outputBudget * 0.85
  const costs = items.map(editTokens).sort((a, b) => b - a)

  let used = 0
  let fits = 0
  for (const cost of costs) {
    if (used + cost > budget) break
    used += cost
    fits++
  }
  // One oversized card must still be proposable on its own; it either fits the
  // response or gets cut short, and refusing to try helps nobody.
  return Math.max(1, fits)
}

// Render every item's id, title, and full content as a block for the system
// prompt. Used only when the whole collection fits under MAX_EMBED_CHARS.
export const renderItemsBlock = (items: AssistantItem[]): string =>
  items
    .map((it, i) => {
      const body = extractText(it.content).trim()
      return (
        `### Item ${i + 1}\n` +
        `id: ${it.id}\n` +
        `Title: ${it.title}\n` +
        `Priority: ${it.priority === undefined ? 'null' : labelText('priority', it.priority)}\n` +
        `Difficulty: ${it.difficulty === undefined ? 'null' : labelText('difficulty', it.difficulty)}\n` +
        `Content:\n${body || '(empty)'}`
      )
    })
    .join('\n\n')

/**
 * The fixed instructions. Nothing here may depend on the collection's current
 * contents: this heads the cached prefix, and any change to it re-bills the
 * whole conversation. Live data goes in `buildContext` instead.
 *
 * `embedded` says whether the collection is given in full (no read tools) or
 * must be fetched through list_items / read_item. It flips only when the
 * collection crosses MAX_EMBED_CHARS, which changes the tools anyway.
 */
export const buildSystem = (embedded: boolean): string =>
  `You are a study assistant embedded in a flashcard app, helping the user work with one collection of learning items (flashcards).\n\n` +
  `The collection's current state (its title, item count, batch limit, the user's other collections` +
  (embedded ? `, and every item in full` : '') +
  `) arrives in system messages during the conversation. It is refreshed whenever it changes, so the most recent one is current and replaces anything earlier.\n\n` +
  `Each learning item is a flashcard with a title (the question/front) and content (the answer/back).\n\n` +
  `Each item also carries two optional 1-5 labels the user can set, and you can read and propose:\n` +
  labelRules() +
  `\nNeither label says how well the user knows the item — that is tracked separately as study progress, which you cannot see. Judge difficulty from the card itself, not from how the user has performed.\n\n` +
  `You can:\n` +
  `- Answer questions about the collection and its items (hardest/best questions, summaries, study advice).\n` +
  `- Add, edit, or delete items when asked.\n` +
  `- Label items by priority and difficulty when asked.\n` +
  `- Reorder the list when asked (e.g. "put X first", "order them from basic to advanced"). Items are given in the list's current order, top first.\n\n` +
  `Rules:\n` +
  (embedded
    ? `- The full collection is given in the latest state message. Base every answer on the actual item content there — read it carefully rather than guessing from titles.\n`
    : `- Use list_items to see the collection before reasoning about it as a whole. The list only has short previews, so before you judge difficulty, compare, or answer questions about what an item actually says, call read_item to get its full content.\n`) +
  `- NEVER claim you created, edited, or deleted anything. The propose_* tools only show the user an approval card — the user makes the final change. After proposing, briefly tell the user to review the card.\n` +
  `- A user message may start with an <open_card> note: the card the user has open in the editor beside this chat, with its id. "This card", "this question", "here" and requests with no other target ("add another diagram", "make the answer shorter") mean that card. Work on it by its id, ${embedded ? 'reading it from the collection' : 'calling read_item if you need its content'}, instead of searching by title. Ignore the note when the user is clearly talking about something else.\n` +
  `- When the user asks for "N exercises/questions", propose exactly N with propose_create_items.\n` +
  `- When new items belong with existing ones ("more questions about git stash"), set after_id to the last of those related items so the new ones land next to them. Leave it out when they don't relate to anything in particular.\n` +
  `- Card titles are plain text by default. Use markdown in a title only when the question is genuinely about code: inline \`code\` for an identifier, or a single fenced code block for a snippet the user must read to answer it. Keep those short, and never put headings, lists, tables or images in a title — a title still has to read as one line in lists and notifications.\n` +
  `- Card content is rich, not plain text: the app renders LaTeX math, interactive function plots and Mermaid diagrams, so never draw graphs or diagrams as ASCII art. In item content: ${RICH_FORMAT_GUIDE} ${ANSWER_SHAPE_GUIDE} Titles may hold inline $...$ math too, but never a plot or a diagram.\n` +
  `- Put every edit you are making into ONE propose_update_items call so the user approves them all at once — never call it repeatedly with a single item each. Cover the whole request in that one call whenever you can; the user approves the batch in one click, so a bigger batch is better for them, and splitting a request across messages costs them more. Only if a request touches more items than the batch limit in the state message, do that many per message (more than that overruns the reply limit and the whole batch is lost), say how many are left, and continue when the user asks.\n` +
  `- To set labels, use propose_label_items, NOT propose_update_items — it leaves the card's text alone, and the batch limit above does not apply to it, so label every item you mean to label in one call.\n` +
  `- To change the order, use propose_reorder_items (one call for the whole new order), never propose_update_items — the order isn't part of a card's text.\n` +
  `- Priority is relative to a goal, and you may not know the user's. If they ask for priorities without saying what they are working toward, ask once what their focus is, then label against it.\n` +
  `- Use the whole range when labeling a set of items. If nearly everything comes out the same level, the labels tell the user nothing.\n` +
  `- Keep chat replies concise and friendly. Use markdown.`

/**
 * The note that opens a user message while a card is open in the editor, so
 * "add a diagram here" has a target. It rides in the user turn rather than the
 * state message: it changes on every click, and a few tokens per message cost
 * less than re-sending the collection snapshot each time the selection moves.
 */
export const renderOpenCard = (item: { id: string; title: string }): string =>
  `<open_card id="${item.id}">${item.title}</open_card>`

/** The collection's live state, sent as a system message whenever it changes. */
export const buildContext = (
  collection: { title: string; description?: string },
  itemCount: number,
  // Present when the collection is small enough to embed in full.
  itemsBlock: string | null,
  // Derived from the collection's own card sizes — see maxProposalsPerMessage.
  maxProposals: number,
  otherCollections: CollectionRef[] = [],
): string =>
  `Current state of the collection.\n\n` +
  `Collection: "${collection.title}"` +
  (collection.description ? `\nDescription: ${collection.description}` : '') +
  `\nIt currently has ${itemCount} learning item${itemCount === 1 ? '' : 's'}.\n` +
  `Batch limit for propose_update_items: ${maxProposals} item${maxProposals === 1 ? '' : 's'} per message.\n\n` +
  (otherCollections.length
    ? `Other collections:\n${otherCollections.map((c) => `- ${c.id}: ${c.title}`).join('\n')}\n\n`
    : '') +
  (itemsBlock
    ? `---\nFull collection (${itemCount} item${itemCount === 1 ? '' : 's'}):\n\n${itemsBlock}`
    : '')
