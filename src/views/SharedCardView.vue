<!-- SharedCardView.vue — /s/:token, what anyone with a shared link sees: one
     card laid out as a short article (question as the headline, answer as the
     body), with the rest of its collection a tap, swipe or arrow key away.
     Read-only, no app bar, and it never touches the local database: a visitor
     has none of the owner's data, only this collection from the server. -->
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

    <article v-else-if="card" ref="articleEl" class="shared-article" :style="swipeStyle">
      <div class="shared-top">
        <v-menu v-if="collection" location="bottom start" max-height="70vh">
          <template #activator="{ props: menuProps }">
            <button v-bind="menuProps" type="button" class="shared-kicker shared-kicker--button" dir="auto">
              <v-icon icon="mdi-format-list-bulleted" size="16" />
              <span>{{ collection.title || card.collectionTitle }}</span>
            </button>
          </template>
          <v-list density="compact" class="py-1" max-width="420">
            <v-list-item
              v-for="(entry, i) in collection.items"
              :key="i"
              :active="i === index"
              color="primary"
              @click="goTo(i)"
            >
              <v-list-item-title class="shared-entry" dir="auto">{{ i + 1 }}. {{ entry.title }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>
        <div v-else-if="card.collectionTitle" class="shared-kicker" dir="auto">{{ card.collectionTitle }}</div>
      </div>

      <div v-if="cardLoading" class="shared-center shared-center--small">
        <v-progress-circular indeterminate />
      </div>

      <template v-else>
        <header class="shared-title">
          <TiptapDisplay v-if="card.titleContent" :content="card.titleContent" />
          <MathText v-else tag="h1" :text="card.title" />
        </header>

        <div class="shared-body">
          <TiptapDisplay :content="card.content || EMPTY_DOC" />
        </div>
      </template>

      <!-- Through the rest of the collection: these, a swipe, or ← / →. -->
      <nav v-if="collection && collection.items.length > 1" class="shared-nav">
        <v-btn variant="tonal" prepend-icon="mdi-chevron-left" :disabled="index <= 0" @click="goTo(index - 1)">
          Previous
        </v-btn>
        <span class="shared-count">{{ index + 1 }} / {{ collection.items.length }}</span>
        <v-btn
          variant="tonal"
          append-icon="mdi-chevron-right"
          :disabled="index >= collection.items.length - 1"
          @click="goTo(index + 1)"
        >
          Next
        </v-btn>
      </nav>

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
        <span class="shared-invite">
          Someone thought you'd like this.
          <a v-if="collection && collection.items.length > 1" href="#" @click.prevent="seeTheRest">Want to see the rest? →</a>
        </span>
      </footer>
    </article>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TiptapDisplay from '@/shared/components/TiptapDisplay.vue'
import MathText from '@/shared/components/MathText.vue'
import {
  getSharedCard,
  getSharedCollection,
  getSharedSibling,
  type SharedCard,
  type SharedCollection
} from '@/database/remote/shares'
import { useSwipeNav } from './study/composables/useSwipeNav'

const props = defineProps<{ token: string }>()
const route = useRoute()
const router = useRouter()

const EMPTY_DOC = { type: 'doc', content: [] }
const card = ref<SharedCard>()
const state = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')
const copied = ref(false)
const canNativeShare = typeof navigator.share === 'function'

// The rest of the shared card's collection. `index` is the card on screen;
// ?i= keeps it across a reload (and in a link copied from here).
const collection = ref<SharedCollection>()
const index = ref(0)
const cardLoading = ref(false)
const cache = new Map<number, SharedCard>()

function queryIndex(): number | undefined {
  const i = Number(route.query.i)
  return Number.isInteger(i) && i >= 0 ? i : undefined
}

async function load() {
  state.value = 'loading'
  try {
    const [shared, col] = await Promise.all([
      getSharedCard(props.token),
      getSharedCollection(props.token).catch(() => undefined)
    ])
    card.value = shared
    state.value = shared ? 'ready' : 'missing'
    if (!shared) return
    document.title = shared.title
    if (col && col.items.length) {
      collection.value = col
      index.value = col.start
      cache.set(col.start, shared)
      const wanted = queryIndex()
      if (wanted !== undefined && wanted !== col.start && wanted < col.items.length) await goTo(wanted)
    }
  } catch {
    state.value = 'error'
  }
}

async function goTo(i: number) {
  const col = collection.value
  if (!col || i < 0 || i >= col.items.length || (i === index.value && !cardLoading.value)) return
  const from = index.value
  index.value = i
  window.scrollTo({ top: 0 })
  let next = cache.get(i)
  if (!next) {
    cardLoading.value = true
    try {
      next = await getSharedSibling(props.token, i)
    } catch {
      next = undefined
    }
    // Another card was picked while this one loaded.
    if (index.value !== i) return
    cardLoading.value = false
    // Gone or unreachable: stay on the card that was showing.
    if (!next) {
      index.value = from
      return
    }
    cache.set(i, next)
  }
  void router.replace({ query: i === col.start ? {} : { i: String(i) } })
  card.value = next
  document.title = next.title
}

const articleEl = ref<HTMLElement | null>(null)
const { offset } = useSwipeNav(articleEl, { prev: () => goTo(index.value - 1), next: () => goTo(index.value + 1) })
const swipeStyle = computed(() => ({
  transform: offset.value ? `translateX(${offset.value}px)` : undefined,
  transition: offset.value ? 'none' : 'transform 0.2s ease-out'
}))

// The next card, or the first one when this is the last.
function seeTheRest() {
  const n = collection.value?.items.length ?? 0
  if (n > 1) void goTo(index.value + 1 < n ? index.value + 1 : 0)
}

function onKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || (e.target as Element | null)?.closest('input, textarea')) return
  if (e.key === 'ArrowLeft') void goTo(index.value - 1)
  else if (e.key === 'ArrowRight') void goTo(index.value + 1)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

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

.shared-top {
  margin-bottom: 12px;
}

.shared-kicker--button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 0 -8px;
  padding: 4px 8px;
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
  text-align: start;

  &:hover {
    background: rgba(var(--v-theme-primary), 0.08);
  }
}

.shared-entry {
  white-space: normal;
}

.shared-center--small {
  min-height: 30vh;
}

.shared-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 40px;
}

.shared-count {
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.7);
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

.shared-invite {
  margin-left: auto;
  text-align: end;
  font-size: 0.95rem;
  color: rgba(var(--v-theme-on-surface), 0.85);

  a {
    color: rgb(var(--v-theme-primary));
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;

    &:hover {
      text-decoration: underline;
    }
  }
}

@media (max-width: 599.98px) {
  .shared-page {
    padding: 28px 16px 48px;
  }
}
</style>
