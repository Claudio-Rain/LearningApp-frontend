// A card's answer cut down to what fits on one shareable picture (see
// makeAnswerImage in utils/shareCover.ts).

import type { JSONContent } from '@tiptap/vue-3'
import { FAST_MODEL, createText } from './client'
import { extractText } from './text'

const SYSTEM = `You condense a flashcard's answer so it fits on one phone-sized image that will be shared in a chat.

Rules:
- Write 2 to 4 lines, one complete idea per line, at most 65 words in total.
- The reader never saw the card: they must walk away understanding the concept, not with new questions. Explain every technical term in plain words ("stdio: the server runs on your own computer and the app talks to it directly"), never just name it.
- Too much to fit? Keep fewer ideas, well explained; drop asides and repetition, never the explanation.
- Write in the same language as the card. A bilingual card keeps both languages only where the answer itself is bilingual.
- Where a line defines or contrasts something, start it with the short term and a colon ("stdio: local server, no network"); the term is highlighted.
- If there is one key takeaway, make it the last line and start it with "→ "; it is shown in a box. At most one.
- Plain text only: no markdown, no bullets, no numbering, no LaTeX. Write formulas as plain text (a² + b² = c²).
- Output only the lines, nothing before or after.`

/** 2-4 plain lines that answer the card's question. Throws if no key is set or the request fails. */
export async function summarizeAnswer(title: string, content: JSONContent | undefined): Promise<string[]> {
  const answer = extractText(content).trim()
  const text = await createText({
    model: FAST_MODEL,
    max_tokens: 400,
    system: SYSTEM,
    messages: [{ role: 'user', content: `<question>${title}</question>\n<answer>${answer || '(empty)'}</answer>` }],
  })
  const lines = text
    .split('\n')
    .map(l => l.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
  if (lines.length === 0) throw new Error('empty summary')
  return lines.slice(0, 4)
}
