<!-- LearningItemPanel.vue -->
<template>
  <div class="content-panel" :class="{ 'content-panel--reading': reading }">
    <LearningItemTitleEditor
      class="content-title-input"
      :class="titleRtl ? 'content-title-input--rtl' : 'content-title-input--ltr'"
      :value="titleContent"
      :readonly="reading"
      @change="handleTitleInput"
    />

    <div v-if="!reading" class="label-row">
      <ItemLabelPicker
        v-for="kind in ITEM_LABEL_KINDS"
        :key="kind"
        :kind="kind"
        :model-value="labelValues[kind]"
        @update:model-value="value => setLabel(kind, value)"
      />
      <ShareItemButton :item="item" />
    </div>

    <LearningItemEditor
      class="editor-fill"
      :value="content"
      :readonly="reading"
      :answering="answering"
      @change="handleContentChange"
      @answer="handleAnswer"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, watch, toRaw, reactive, computed } from 'vue'
import { formatISO } from 'date-fns'
import type { JSONContent } from '@tiptap/vue-3'
import { editLearningItem } from '../../database'
import type { ItemLabelPatch, LearningItem } from '../../database/types'
import LearningItemEditor from './LearningItemEditor.vue'
import LearningItemTitleEditor from './LearningItemTitleEditor.vue'
import ItemLabelPicker from './ItemLabelPicker.vue'
import ShareItemButton from './ShareItemButton.vue'
import { streamAnswer, getApiKey, setApiKey, extractText } from '../../utils/claude'
import { markdownToTiptap } from '../../utils/markdown'
import { applyTitleDoc, docToPlainTitle, titleDoc } from '../../utils/itemTitle'
import { ITEM_LABEL_KINDS, type ItemLabelKind } from '../../utils/itemLabels'
import { useItemLabels } from '../composables/useItemLabels'

const props = defineProps<{
  item: LearningItem
  /** Reading mode (phone): title and content only, nothing editable. */
  reading?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:content', id: string, content: JSONContent, lastModified: string): void
  // `titleContent` is null when the title is plain text, so listeners can clear
  // a rich title they were holding rather than leave a stale one behind.
  (
    e: 'update:title',
    id: string,
    title: string,
    lastModified: string,
    titleContent: JSONContent | null
  ): void
  (e: 'update:labels', id: string, patch: ItemLabelPatch, lastModified: string): void
}>()

// Labels save themselves on click (no debounce — one click is the whole edit);
// the emit only lets the list view mirror the change without a reload.
const labels = useItemLabels(
  computed(() => props.item),
  (id, patch, lastModified) => emit('update:labels', id, patch, lastModified)
)
const labelValues = computed(() => ({
  priority: labels.priority.value,
  difficulty: labels.difficulty.value
}))
const setLabel = (kind: ItemLabelKind, value: number | null) => labels.set(kind, value)

// Track which item ids are currently being answered, so each item's Answer
// button locks independently. Switching to another item leaves its button
// usable even while a previous item is still generating.
const answeringIds = reactive(new Set<string>())
const answering = computed(() => answeringIds.has(props.item.id!))

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

// Reveal the finished markdown into the editor word-by-word as rich text,
// trailing a bold caret so it reads like Claude is writing it live.
// Only animate into the live editor while the user is still viewing the item
// the answer was generated for. If they've switched away, skip the typing so we
// don't write item A's answer into item B's editor.
const typeOut = async (markdown: string, itemId: string) => {
  const tokens = markdown.match(/\s+|\S+/g) ?? []
  let shown = ''
  for (const token of tokens) {
    shown += token
    if (props.item.id === itemId) {
      content.value = markdownToTiptap(shown + ' ▋')
    }
    await sleep(45)
  }
  if (props.item.id === itemId) {
    content.value = markdownToTiptap(markdown)
  }
}

const handleAnswer = async () => {
  // Bind this whole operation to the item it started on, so switching items
  // mid-answer doesn't move the lock or the result onto a different item.
  const item = toRaw(props.item)
  const itemId = item.id!
  if (answeringIds.has(itemId)) return
  // Don't overwrite an item that already has an answer unless the user confirms.
  if (extractText(content.value).trim()) {
    if (!confirm('This item already has content. Replace it with a new answer?')) return
  }
  if (!(await getApiKey())) {
    const key = prompt('Paste your Anthropic API key (stored only in this browser, used directly from it):')
    if (!key?.trim()) return
    await setApiKey(key)
  }
  // Capture the prompt inputs for this item now; the live refs may change if the
  // user switches items while the answer is still generating.
  const promptTitle = docToPlainTitle(titleContent.value)
  const promptContent = content.value
  answeringIds.add(itemId)
  let accumulated = ''
  try {
    // Collect the whole answer silently — no raw text shown to the user.
    await streamAnswer(promptTitle, promptContent, (chunk) => {
      accumulated += chunk
    })
    // Then write it out as rich text with the typing caret.
    await typeOut(accumulated, itemId)
    const answerContent = markdownToTiptap(accumulated)
    const lastModified = formatISO(new Date())
    // Always save to the item this answer was generated for.
    await editLearningItem({ ...item, content: answerContent, lastModified })
    emit('update:content', itemId, answerContent, lastModified)
  } catch (err) {
    console.error('Claude answer failed:', err)
  } finally {
    answeringIds.delete(itemId)
  }
}

const content = ref<JSONContent>(
  typeof props.item.content === 'string'
    ? { type: 'doc', content: [] }
    : props.item.content ?? { type: 'doc', content: [] }
)
const titleContent = ref<JSONContent>(titleDoc(props.item))

// The whole title aligns by its first letter: a Persian-first title sits
// right, an English-first one left, even when a line in the other language
// follows. Each line still reads in its own direction.
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
const titleRtl = computed(() => {
  const first = docToPlainTitle(titleContent.value).match(/\p{L}/u)?.[0]
  return !!first && RTL_LETTER.test(first)
})

watch(() => props.item.id, () => {
  console.log('[LearningItemPanel] item ID changed', { newId: props.item.id, contentLength: props.item.content ? JSON.stringify(props.item.content).length : 0 })
  content.value = typeof props.item.content === 'string'
    ? { type: 'doc', content: [] }
    : props.item.content ?? { type: 'doc', content: [] }
  titleContent.value = titleDoc(props.item)
})

let contentTimer: ReturnType<typeof setTimeout> | null = null
let titleTimer: ReturnType<typeof setTimeout> | null = null

// The same item changed from outside (a pull, the assistant, another device):
// show the new title and content, unless an edit of that field is waiting to be
// saved here (the editors also skip it while they have the caret).
watch(
  () => [props.item.title, props.item.titleContent] as const,
  () => {
    if (!titleTimer) titleContent.value = titleDoc(props.item)
  }
)
watch(
  () => props.item.content,
  next => {
    if (contentTimer || typeof next === 'string') return
    content.value = next ?? { type: 'doc', content: [] }
  }
)

const handleContentChange = (val: JSONContent) => {
  console.log('[LearningItemPanel] handleContentChange', { itemId: props.item.id, contentLength: JSON.stringify(val).length, content: JSON.stringify(val) })
  content.value = val
  if (contentTimer) clearTimeout(contentTimer)
  contentTimer = setTimeout(async () => {
    contentTimer = null
    console.log('[LearningItemPanel] saving to DB after 500ms', { itemId: props.item.id, contentLength: JSON.stringify(val).length, content: JSON.stringify(val) })
    const lastModified = formatISO(new Date())
    await editLearningItem({
      ...toRaw(props.item),
      content: val,
      lastModified
    })
    console.log('[LearningItemPanel] emitting update:content', { itemId: props.item.id, contentLength: JSON.stringify(val).length, content: JSON.stringify(val) })
    emit('update:content', props.item.id!, val, lastModified)
  }, 500)
}

const handleTitleInput = (doc: JSONContent) => {
  titleContent.value = doc
  // An empty title isn't a title — leave the last saved one in place.
  if (!docToPlainTitle(doc)) return
  if (titleTimer) clearTimeout(titleTimer)
  titleTimer = setTimeout(async () => {
    titleTimer = null
    const lastModified = formatISO(new Date())
    const next = applyTitleDoc({ ...toRaw(props.item), lastModified }, doc)
    await editLearningItem(next)
    emit('update:title', props.item.id!, next.title, lastModified, next.titleContent ?? null)
  }, 500)
}
</script>

<style scoped>
.content-panel {
  padding-left: .5rem;
  width: 100%;
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}

.editor-fill {
  flex: 1;
  min-height: 0;
}

/* Sits between the title and the editor toolbar: close enough to the title to
   read as metadata about the item, not as part of the editing surface. */
.label-row {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 2px 0 8px 16px;
}

/* Wider screens: the whole pane, with one even margin, so the title, the
   labels, the toolbar and the text all share the same two edges. (A centered,
   narrower column was tried and looked wrong here.) */
@media (min-width: 600px) {
  .content-panel {
    padding: 22px 28px 0;
  }

  .content-title-input {
    padding: 0 0 6px;
  }

  .content-title-input :deep(.ProseMirror) {
    padding-inline: 0;
  }

  .label-row {
    padding: 0 0 14px;
  }

  .editor-fill :deep(.ProseMirror) {
    padding-inline: 0;
  }
}

/* Keep the title at its natural height so it doesn't stretch the column
   and push the editor toolbar down. Type scale lives in the title editor. */
.content-title-input {
  flex: 0 0 auto;
  padding: 8px 0;
}

/* Overrides each paragraph's own `text-align: start` (richContent.scss). */
.content-title-input--rtl :deep(.ProseMirror p) {
  text-align: right;
}
.content-title-input--ltr :deep(.ProseMirror p) {
  text-align: left;
}

/* On a phone: one 16px gutter for everything — title, labels, toolbar and
   body — instead of the body running almost to the screen's edge while the
   title sat further in. And more air between paragraphs. */
@media (max-width: 599.98px) {
  .content-panel {
    padding-left: 0;
  }

  .editor-fill :deep(.editor-menu) {
    padding-inline: 16px;
  }

  .editor-fill :deep(.ProseMirror) {
    padding: 0 16px 24px;
  }

  /* Reading mode: the question is the page's title, big and bold with room
     around it (Notion-style), and the body gets the rest. */
  .content-panel--reading .content-title-input {
    margin: 0 16px;
    padding: 24px 0 8px;
  }

  .content-panel--reading .content-title-input :deep(.ProseMirror) {
    padding: 0;
  }

  /* On the <p>: the title editor sizes its paragraphs itself. */
  .content-panel--reading .content-title-input :deep(.ProseMirror p) {
    font-size: 1.75rem;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
    text-wrap: balance;
    padding: 0;
  }

  /* A second line (usually the translation) reads as a subtitle. */
  .content-panel--reading .content-title-input :deep(.ProseMirror p + p) {
    margin-top: 8px;
    font-size: 1.1rem;
    font-weight: 500;
    line-height: 1.35;
    letter-spacing: 0;
    color: rgba(var(--v-theme-on-surface), 0.6);
  }

  .content-panel--reading .editor-fill :deep(.ProseMirror) {
    padding-top: 12px;
    font-size: 1.02rem;
    line-height: 1.7;
  }

  /* Step headings keep their own spacing (richContent.scss). */
  .editor-fill :deep(.ProseMirror p:not(.step-heading)) {
    margin: 0.7rem 0;
  }
}
</style>