<!-- ShareProgressButton.vue — the progress page as a phone-sized picture: see
     it first, then share it (phone), copy it or download it. Drawn from the
     page's own data (utils/progressImage.ts); no AI, works offline. -->
<template>
  <v-btn
    icon="mdi-share-variant-outline"
    variant="text"
    size="small"
    title="Share progress"
    :disabled="!snapshot"
    @click="openDialog"
  />

  <v-dialog v-model="open" max-width="420">
    <v-card>
      <div class="preview">
        <img v-if="image" :src="image.src" alt="Your study progress as an image" />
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
          @click="share"
        >
          Share…
        </v-btn>
        <v-btn v-else color="primary" variant="flat" :disabled="!image" prepend-icon="mdi-content-copy" @click="copy">
          Copy image
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-snackbar v-model="toast" :timeout="2500">{{ toastText }}</v-snackbar>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { makeProgressImage } from '@/utils/progressImage'
import type { ProgressSnapshot } from '../progressSnapshot'

const props = defineProps<{ snapshot?: ProgressSnapshot }>()

const open = ref(false)
const image = ref<{ src: string; jpeg: Blob; png: Blob }>()
const toast = ref(false)
const toastText = ref('')
const say = (text: string) => {
  toastText.value = text
  toast.value = true
}

// The OS share sheet is for phones; on a computer, copy and paste is the way.
const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const canShareFiles =
  typeof navigator !== 'undefined' &&
  typeof navigator.canShare === 'function' &&
  navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] })

const clear = () => {
  if (image.value) URL.revokeObjectURL(image.value.src)
  image.value = undefined
}

// Drawn fresh each time, so it always shows the page as it is now.
async function openDialog() {
  if (!props.snapshot) return
  clear()
  open.value = true
  try {
    const { jpeg, png } = await makeProgressImage(props.snapshot, location.host)
    image.value = { src: URL.createObjectURL(jpeg), jpeg, png }
  } catch (err) {
    console.warn('[share progress]', err)
    open.value = false
    say("Couldn't make the image")
  }
}

const fileName = () => `progress-${props.snapshot?.date.replace(/[\s,]+/g, '-') ?? 'today'}.jpg`

async function share() {
  if (!image.value) return
  try {
    await navigator.share({ files: [new File([image.value.jpeg], fileName(), { type: 'image/jpeg' })] })
  } catch {
    // Cancelled.
  }
}

async function copy() {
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
  a.download = fileName()
  a.click()
}

onBeforeUnmount(clear)
</script>

<style scoped>
.preview {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 420px;
  padding: 16px 16px 0;
}

.preview img {
  display: block;
  max-width: 100%;
  max-height: 70vh;
  border-radius: 12px;
}
</style>
