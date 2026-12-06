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

  <v-snackbar v-model="toast" timeout="2000" location="bottom">{{ toastText }}</v-snackbar>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { LearningItem } from '@/database/types'
import { getShareToken, shareLearningItem, shareUrl, unshareLearningItem } from '@/database/remote/shares'
import { makeCardImage, makeShareCover, type CardPicture } from '@/utils/shareCover'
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

watch(open, isOpen => {
  if (isOpen) void load()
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

/**
 * The card's front as a picture. On a phone it goes to the share sheet (any
 * app, as a photo); elsewhere it's copied to paste into a chat, or downloaded
 * when even that isn't allowed.
 */
async function sendImage() {
  imaging.value = true
  try {
    const blob = await makeCardImage(await picture())
    const file = new File([blob], 'card.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], ...(url.value ? { text: url.value } : {}) })
      } catch {
        // Cancelled.
      }
      return
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      say('Image copied: paste it in the chat')
    } catch {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'card.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
      say('Image downloaded')
    }
  } catch {
    say("Couldn't make the image")
  } finally {
    imaging.value = false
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

.share-chip:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
</style>
