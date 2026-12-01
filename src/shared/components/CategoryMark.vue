<template>
  <!-- The love look: a heart that beats and glows, with two sparkles
       twinkling around it. Never on a tile. -->
  <span v-if="loved" class="cat-mark cat-mark--loved" :style="{ '--cat-color': color }">
    <v-icon :icon="LOVED_ICON" :size="size" :color="color" />
    <span class="cat-sparkle cat-sparkle--a">✦</span>
    <span class="cat-sparkle cat-sparkle--b">✦</span>
  </span>
  <!-- Otherwise its icon (lightened, so dark colors still read on a dark
       background) or a dot. As a tile, the icon sits on a soft square of its
       own color, like an app icon. -->
  <span v-else-if="tile" class="cat-tile" :style="{ '--cat-color': color }">
    <v-icon v-if="category?.icon" :icon="category.icon" :size="size" :style="{ color: light }" />
    <span v-else class="cat-dot" :style="{ backgroundColor: light, width: `${dot}px`, height: `${dot}px` }" />
  </span>
  <v-icon v-else-if="category?.icon" class="cat-mark" :icon="category.icon" :size="size" :style="{ color: light }" />
  <span v-else class="cat-mark cat-dot" :style="{ backgroundColor: color, width: `${dot}px`, height: `${dot}px` }" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Category } from '@/database/types'
import { DEFAULT_CATEGORY_COLOR, LOVED_ICON } from '@/utils/categoryColors'
import { isLoveLook } from '@/utils/categoryEffects'

const props = withDefaults(defineProps<{
  category: Pick<Category, 'color' | 'icon' | 'effect'> | undefined
  /** Icon size in px; the dot is a bit smaller. */
  size?: number
  /** On a rounded square of the category's color (not for the love look). */
  tile?: boolean
}>(), { size: 16 })

const color = computed(() => props.category?.color || DEFAULT_CATEGORY_COLOR)
const light = computed(() => `color-mix(in srgb, ${color.value} 72%, #fff)`)
const loved = computed(() => isLoveLook(props.category))
const dot = computed(() => Math.round(props.size * 0.62))
</script>

<style scoped>
.cat-mark {
  flex-shrink: 0;
}

.cat-dot {
  display: inline-block;
  border-radius: 50%;
}

.cat-tile {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--cat-color) 22%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--cat-color) 30%, transparent);
}

.cat-mark--loved {
  position: relative;
  display: inline-flex;
  animation: cat-heartbeat 1.8s ease-in-out infinite;
  filter: drop-shadow(0 0 4px var(--cat-color)) drop-shadow(0 0 9px color-mix(in srgb, var(--cat-color) 45%, transparent));
}

.cat-sparkle {
  position: absolute;
  font-size: 7px;
  line-height: 1;
  color: #fff;
  pointer-events: none;
  animation: cat-twinkle 2.4s ease-in-out infinite;
}

.cat-sparkle--a {
  top: -4px;
  right: -5px;
}

.cat-sparkle--b {
  bottom: -3px;
  left: -5px;
  font-size: 5px;
  animation-delay: 1.2s;
}

/* Two quick beats, then a rest, like a real heart. */
@keyframes cat-heartbeat {
  0%, 40%, 100% { transform: scale(1); }
  10% { transform: scale(1.18); }
  20% { transform: scale(1.02); }
  30% { transform: scale(1.14); }
}

@keyframes cat-twinkle {
  0%, 100% { opacity: 0; transform: scale(0.4) rotate(0deg); }
  50% { opacity: 1; transform: scale(1) rotate(90deg); }
}

@media (prefers-reduced-motion: reduce) {
  .cat-mark--loved,
  .cat-sparkle {
    animation: none;
  }
}
</style>

<style>
/* The love look's name: a frost-like shine sweeping across it, with a soft
   pink glow. Global, as names are rendered by whoever shows them. */
.cat-name--loved {
  background: linear-gradient(100deg, #f48fb1 0%, #f8bbd0 35%, #ffffff 50%, #f8bbd0 65%, #f48fb1 100%);
  background-size: 250% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent !important;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 0 6px rgba(236, 64, 122, 0.35));
  animation: cat-shimmer 3.5s linear infinite;
}

@keyframes cat-shimmer {
  from { background-position: 125% 0; }
  to { background-position: -125% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .cat-name--loved {
    animation: none;
    background-position: 50% 0;
  }
}
</style>
