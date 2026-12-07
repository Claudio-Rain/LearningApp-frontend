<!-- ShareItemButton.vue — make a public, read-only link to one card and pass it
     on: copy it, the phone's own share sheet, or straight to WhatsApp, X or
     Telegram. The link's preview shows the card's first image (see
     utils/shareCover.ts). Online only: nothing here touches the local DB. -->
<template>
  <v-menu v-model="open" location="bottom end" :close-on-content-click="false">
    <template #activator="{ props: menuProps }">
      <v-btn
        v-if="icon"
        v-bind="menuProps"
        icon="mdi-share-variant-outline"
        variant="text"
        title="Share"
      />
      <button v-else v-bind="menuProps" type="button" class="share-chip" :class="{ 'is-shared': !!token }" title="Share">
        <v-icon :icon="token ? 'mdi-link-variant' : 'mdi-share-variant-outline'" size="14" />
        <span>{{ token ? 'Shared' : 'Share' }}</span>
      </button>
    </template>

    <v-card min-width="300" max-width="360">
      <div v-if="loading" class="pa-6 d-flex justify-center">
        <v-progress-circular indeterminate size="24" />
      </div>

      <template v-else-if="!token">
        <v-card-text class="pb-2">
          <div class="text-subtitle-2 mb-1">Share this card</div>
          <div class="text-body-2 text-medium-emphasis">
            Anyone with the link can read this card and go through the rest of its collection. You can stop sharing at any time.
          </div>
          <div v-if="error" class="text-body-2 text-error mt-2">{{ error }}</div>
        </v-card-text>
        <v-card-actions>
          <v-btn variant="text" :loading="imaging" prepend-icon="mdi-image-outline" @click="sendImage">
            As image
          </v-btn>
          <v-spacer />
          <v-btn color="primary" variant="flat" :loading="working" prepend-icon="mdi-link-variant" @click="create">
            Create link
          </v-btn>
        </v-card-actions>
      </template>

      <template v-else>
        <v-card-text class="pb-1">
          <div class="text-subtitle-2 mb-2">Public link</div>
          <v-text-field
            :model-value="url"
            readonly
            density="compact"
            variant="outlined"
            hide-details
            append-inner-icon="mdi-content-copy"
            @click:append-inner="copy"
            @focus="(e: FocusEvent) => (e.target as HTMLInputElement).select()"
          />
          <div v-if="error" class="text-body-2 text-error mt-2">{{ error }}</div>
        </v-card-text>

        <v-list density="compact" class="py-1">
          <v-list-item v-if="canNativeShare" prepend-icon="mdi-export-variant" title="Share…" @click="nativeShare" />
          <v-list-item prepend-icon="mdi-content-copy" title="Copy link" @click="copy" />
          <v-list-item
            prepend-icon="mdi-image-outline"
            title="Send as image"
            subtitle="A picture of the question, for any app"
            :disabled="imaging"
            @click="sendImage"
          />
          <v-list-item prepend-icon="mdi-whatsapp" title="WhatsApp" :href="whatsappUrl" target="_blank" rel="noopener" />
          <v-list-item prepend-icon="mdi-alpha-x-box-outline" title="X" :href="xUrl" target="_blank" rel="noopener" />
          <v-list-item prepend-icon="mdi-send-outline" title="Telegram" :href="telegramUrl" target="_blank" rel="noopener" />
          <v-list-item prepend-icon="mdi-open-in-new" title="Open page" :href="url" target="_blank" rel="noopener" />
          <v-divider class="my-1" />
          <v-list-item
            prepend-icon="mdi-image-refresh-outline"
            title="Update preview"
            subtitle="After changing the card"
            :disabled="working"
            @click="create"
          />
          <v-list-item prepend-icon="mdi-link-variant-off" title="Stop sharing" base-color="error" :disabled="working" @click="stop" />
        </v-list>
      </template>
    </v-card>
  </v-menu>

  <!-- "Send as image": see it first, then copy, download or (phone) share it. -->
  <v-dialog v-model="imageOpen" max-width="440">
    <v-card>
      <!-- The question alone (they think, then open the link), or with a short
           AI summary of the answer so the picture stands on its own. -->
      <div class="image-mode">
        <v-btn-toggle v-model="imageMode" mandatory density="compact" variant="outlined" divided>
          <v-btn value="question" size="small">Question</v-btn>
          <v-btn value="answer" size="small">With answer</v-btn>
        </v-btn-toggle>
        <v-btn
          v-if="imageMode === 'answer'"
          icon="mdi-refresh"
          size="small"
          variant="text"
          title="Summarize again"
          :disabled="imaging"
          @click="resummarize"
        />
      </div>
      <div class="image-preview">
        <img v-if="image && !imaging" :src="image.src" alt="The card as an image" />
        <div v-else-if="!imaging && imageError" class="text-body-2 text-medium-emphasis pa-4">{{ imageError }}</div>
        <v-progress-circular v-else indeterminate />
      </div>
      <v-card-actions class="flex-wrap">
        <v-btn :disabled="!image" prepend-icon="mdi-download" @click="download">Download</v-btn>
        <v-spacer />
        <v-btn
          v-if="canShareFiles && touch"
          color="primary"
          variant="flat"
          :disabled="!image"
          prepend-icon="mdi-export-variant"
          @click="shareImage"
        >
          Share…
        </v-btn>
        <v-btn
          v-else
          color="primary"
          variant="flat"
          :disabled="!image"
          prepend-icon="mdi-content-copy"
          @click="copyImage"
        >
          Copy image
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-snackbar v-model="toast" timeout="2000" location="bottom">{{ toastText }}</v-snackbar>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { LearningItem } from '@/database/types'
import { getShareToken, shareLearningItem, shareUrl, unshareLearningItem } from '@/database/remote/shares'
import { makeAnswerImage, makeCardImage, makeShareCover, type CardPicture } from '@/utils/shareCover'
import { summarizeAnswer } from '@/utils/claude/summary'
import { ApiError } from '@/database/remote/api'
import { getCollections } from '@/database/local/collections'

const props = defineProps<{
  item: LearningItem
  /** A plain icon button (the phone's top bar) instead of the chip. */
  icon?: boolean
}>()

const open = ref(false)
const loading = ref(false)
const working = ref(false)
const imaging = ref(false)
const token = ref<string>()
const error = ref<string>()
const toast = ref(false)
const toastText = ref('')

// Once synced, the local id is the server's.
const remoteId = computed(() => props.item.remoteId ?? props.item.id)
const url = computed(() => (token.value ? shareUrl(token.value) : ''))
const shareText = computed(() => props.item.title)
const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

const whatsappUrl = computed(() => `https://wa.me/?text=${encodeURIComponent(`${shareText.value}\n${url.value}`)}`)
const xUrl = computed(() => `https://x.com/intent/post?text=${encodeURIComponent(shareText.value)}&url=${encodeURIComponent(url.value)}`)
const telegramUrl = computed(() => `https://t.me/share/url?url=${encodeURIComponent(url.value)}&text=${encodeURIComponent(shareText.value)}`)

const say = (text: string) => {
  toastText.value = text
  toast.value = true
}

const explain = (err: unknown) =>
  err instanceof ApiError && err.kind === 'not-found'
    ? "This card isn't on the server yet. Try again once it has synced."
    : err instanceof ApiError && (err.kind === 'unreachable' || err.kind === 'timeout')
      ? 'No connection. Sharing needs the server.'
      : "Couldn't share this card."

// Another card opened in the same pane: forget the last one's link.
watch(remoteId, () => {
  token.value = undefined
  error.value = undefined
  if (open.value) void load()
})

// Drawn ahead only for the question alone: the answer version costs a request.
watch(open, isOpen => {
  if (isOpen) void load().then(() => (imageMode.value === 'question' ? prepareImage() : undefined)).catch(() => undefined)
})

onBeforeUnmount(() => {
  if (image.value) URL.revokeObjectURL(image.value.src)
})

async function load() {
  if (!remoteId.value) return
  error.value = undefined
  loading.value = true
  try {
    token.value = await getShareToken(remoteId.value)
  } catch (err) {
    error.value = explain(err)
  } finally {
    loading.value = false
  }
}

/** Makes the link (or refreshes its preview picture) and copies it. */
async function create() {
  if (!remoteId.value) return
  const isNew = !token.value
  error.value = undefined
  working.value = true
  try {
    const cover = await makeShareCover(await picture())
    token.value = await shareLearningItem(remoteId.value, cover)
    // The picture's footer now has the link.
    void prepareImage().catch(() => undefined)
    if (isNew) await copy()
    else say('Preview updated')
  } catch (err) {
    error.value = explain(err)
  } finally {
    working.value = false
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    say('Link copied')
  } catch {
    say("Couldn't copy; select the link and copy it")
  }
}

async function nativeShare() {
  try {
    await navigator.share({ title: shareText.value, url: url.value })
  } catch {
    // Cancelled by the person: nothing to say.
  }
}

async function picture(): Promise<CardPicture> {
  const collection = (await getCollections().catch(() => [])).find(c => c.id === props.item.collectionId)
  return { title: props.item.title, collectionTitle: collection?.title, content: props.item.content, url: url.value || undefined }
}

// --- "Send as image" ------------------------------------------------------
// Drawn in the background as soon as the menu opens, so the preview is there
// when it's asked for. Redrawn only when the card, or its link, changes.

interface CardImage {
  key: string
  src: string
  jpeg: Blob
  png: Blob
}

const image = ref<CardImage>()
const imageOpen = ref(false)
const imageMode = ref<'question' | 'answer'>('question')
const imageError = ref<string>()
let drawing: { key: string; promise: Promise<void> } | undefined

// The summary written ahead (content.mjs summaries) costs nothing; otherwise one
// is asked for, once per version of the card. "Summarize again" asks anew.
let summary: { key: string; lines: Promise<string[]> } | undefined
let summaryRun = 0
const summaryKey = () => `${props.item.id}|${props.item.lastModified}`
const storedLines = () => (summaryRun === 0 ? (props.item.shareSummary ?? '').split('\n').map(l => l.trim()).filter(Boolean) : [])
function answerLines(): Promise<string[]> {
  const stored = storedLines()
  if (stored.length) return Promise.resolve(stored)
  const key = summaryKey()
  if (summary?.key !== key) {
    const lines = summarizeAnswer(props.item.title, props.item.content)
    summary = { key, lines }
    lines.catch(() => {
      if (summary?.lines === lines) summary = undefined
    })
  }
  return summary.lines
}

watch(imageMode, () => {
  if (imageOpen.value) void sendImage()
})

function resummarize() {
  summary = undefined
  summaryRun++
  void sendImage()
}

// The OS share sheet is for phones; on a computer, copy and paste is the way.
const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const canShareFiles =
  typeof navigator !== 'undefined' &&
  typeof navigator.canShare === 'function' &&
  navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] })

// "Summarize again" bumps summaryRun, so the same card is drawn again with the new summary.
const imageKey = () =>
  `${props.item.id}|${props.item.lastModified}|${url.value}|${imageMode.value === 'answer' ? `a${summaryRun}` : 'q'}`

function prepareImage(): Promise<void> {
  const key = imageKey()
  if (image.value?.key === key) return Promise.resolve()
  if (drawing?.key === key) return drawing.promise
  const withAnswer = imageMode.value === 'answer'
  const promise = (async () => {
    const card = await picture()
    const { jpeg, png } = withAnswer ? await makeAnswerImage(card, await answerLines()) : await makeCardImage(card)
    if (imageKey() !== key) return
    if (image.value) URL.revokeObjectURL(image.value.src)
    image.value = { key, src: URL.createObjectURL(jpeg), jpeg, png }
  })().finally(() => {
    if (drawing?.key === key) drawing = undefined
  })
  drawing = { key, promise }
  return promise
}

// Switching mode mid-draw starts another run; only the latest one settles the dialog.
let imageRun = 0
async function sendImage() {
  const run = ++imageRun
  imageOpen.value = true
  imaging.value = true
  imageError.value = undefined
  const withAnswer = imageMode.value === 'answer'
  try {
    await prepareImage()
  } catch (err) {
    if (run !== imageRun) return
    if (!withAnswer) {
      imageOpen.value = false
      say("Couldn't make the image")
    } else {
      // Stay in the dialog: "Question" still works without a key or a connection.
      if (image.value) URL.revokeObjectURL(image.value.src)
      image.value = undefined
      imageError.value =
        err instanceof Error && err.message === 'No API key set'
          ? 'Adding the answer needs your Claude API key (Settings).'
          : "Couldn't summarize the answer. Try again, or send the question alone."
    }
  } finally {
    if (run === imageRun) imaging.value = false
  }
}

async function copyImage() {
  if (!image.value) return
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image.value.png })])
    say('Image copied: paste it in the chat')
  } catch {
    say("Couldn't copy; use Download")
  }
}

function download() {
  if (!image.value) return
  const a = document.createElement('a')
  a.href = image.value.src
  a.download = 'card.jpg'
  a.click()
}

async function shareImage() {
  if (!image.value) return
  const file = new File([image.value.jpeg], 'card.jpg', { type: 'image/jpeg' })
  try {
    await navigator.share({ files: [file], ...(url.value ? { text: url.value } : {}) })
  } catch {
    // Cancelled.
  }
}

async function stop() {
  if (!remoteId.value) return
  working.value = true
  try {
    await unshareLearningItem(remoteId.value)
    token.value = undefined
    say('Link removed')
  } catch (err) {
    error.value = explain(err)
  } finally {
    working.value = false
  }
}
</script>

<style scoped>
/* Same shape as the label chips next to it (ItemLabelPicker). */
.share-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px dashed currentColor;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1.6;
  letter-spacing: 0.01em;
  cursor: pointer;
  transition: background 0.15s ease;
}

.share-chip.is-shared {
  border-style: solid;
  color: rgb(var(--v-theme-primary));
}

.image-mode {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 16px 16px 0;
}

.image-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 300px;
  padding: 16px 16px 0;
}

.image-preview img {
  display: block;
  max-width: 100%;
  max-height: 65vh;
  border-radius: 8px;
}

.share-chip:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
</style>
