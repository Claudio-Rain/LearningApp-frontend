<!-- SharedCardView.vue — /s/:token, what anyone with a shared link sees: one
     card laid out as a short article (question as the headline, answer as the
     body). Read-only, no app bar, and it never touches the local database: a
     visitor has none of the owner's data, only this card from the server. -->
<template>
  <div class="shared-page">
    <div v-if="state === 'loading'" class="shared-center">
      <v-progress-circular indeterminate />
    </div>

    <div v-else-if="state === 'missing'" class="shared-center text-center">
      <v-icon icon="mdi-link-variant-off" size="40" class="mb-3 text-medium-emphasis" />
      <div class="text-h6">This link isn't available</div>
      <div class="text-body-2 text-medium-emphasis mt-1">It may have been removed by the person who shared it.</div>
    </div>

    <div v-else-if="state === 'error'" class="shared-center text-center">
      <v-icon icon="mdi-cloud-off-outline" size="40" class="mb-3 text-medium-emphasis" />
      <div class="text-h6">Couldn't load this card</div>
      <v-btn class="mt-4" variant="tonal" @click="load">Try again</v-btn>
    </div>

    <article v-else-if="card" class="shared-article">
      <div v-if="card.collectionTitle" class="shared-kicker" dir="auto">{{ card.collectionTitle }}</div>

      <header class="shared-title">
        <TiptapDisplay v-if="card.titleContent" :content="card.titleContent" />
        <MathText v-else tag="h1" :text="card.title" />
      </header>

      <div class="shared-body">
        <TiptapDisplay :content="card.content || EMPTY_DOC" />
      </div>

      <footer class="shared-footer">
        <v-btn
          v-if="canNativeShare"
          variant="tonal"
          size="small"
          prepend-icon="mdi-export-variant"
          @click="nativeShare"
        >
          Share
        </v-btn>
        <v-btn v-else variant="tonal" size="small" prepend-icon="mdi-content-copy" @click="copy">
          {{ copied ? 'Copied' : 'Copy link' }}
        </v-btn>
        <span class="shared-brand">Learning App</span>
      </footer>
    </article>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import TiptapDisplay from '@/shared/components/TiptapDisplay.vue'
import MathText from '@/shared/components/MathText.vue'
import { getSharedCard, type SharedCard } from '@/database/remote/shares'

const props = defineProps<{ token: string }>()

const EMPTY_DOC = { type: 'doc', content: [] }
const card = ref<SharedCard>()
const state = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')
const copied = ref(false)
const canNativeShare = typeof navigator.share === 'function'

async function load() {
  state.value = 'loading'
  try {
    card.value = await getSharedCard(props.token)
    state.value = card.value ? 'ready' : 'missing'
    if (card.value) document.title = card.value.title
  } catch {
    state.value = 'error'
  }
}

async function nativeShare() {
  try {
    await navigator.share({ title: card.value?.title, url: location.href })
  } catch {
    // Cancelled.
  }
}

async function copy() {
  await navigator.clipboard.writeText(location.href).catch(() => undefined)
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}

onMounted(load)
</script>

<style scoped lang="scss">
.shared-page {
  min-height: 100vh;
  padding: 48px 20px 64px;
}

.shared-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
}

/* One readable column, like an article. */
.shared-article {
  max-width: 720px;
  margin: 0 auto;
}

.shared-kicker {
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--v-theme-primary));
  margin-bottom: 12px;
}

/* The question is the headline, whether it's plain text or a rich title. */
.shared-title {
  margin-bottom: 28px;

  :deep(h1),
  :deep(.ProseMirror p) {
    font-size: clamp(1.75rem, 4vw, 2.5rem);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
    text-wrap: balance;
    margin: 0;
  }

  /* A second line (usually the translation) reads as a subtitle. */
  :deep(.ProseMirror p + p) {
    margin-top: 10px;
    font-size: 1.2rem;
    font-weight: 500;
    line-height: 1.4;
    letter-spacing: 0;
    color: rgba(var(--v-theme-on-surface), 0.6);
  }
}

.shared-body {
  font-size: 1.08rem;
  line-height: 1.75;

  :deep(.ProseMirror p:not(.step-heading)) {
    margin: 0.8rem 0;
  }

  :deep(img) {
    display: block;
    margin: 1.5rem auto;
    border-radius: 8px;
  }
}

.shared-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 48px;
  padding-top: 20px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.shared-brand {
  margin-left: auto;
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

@media (max-width: 599.98px) {
  .shared-page {
    padding: 28px 16px 48px;
  }
}
</style>
