<template>
  <div class="header-top">
    <div class="header-center">
      <div class="study-subtitle">
        <div class="counter-nav">
          <button class="counter-nav-btn" :disabled="currentIndex === 0" title="Previous card" @click="emit('prev')">&#8249;</button>
          <input
            v-model="jumpInput"
            type="number"
            class="counter-input"
            :min="1"
            :max="total"
            @keydown.enter="submitJump"
            @blur="submitJump"
          />
          <span class="counter-sep">/</span>
          <span class="counter-total">{{ total }}</span>
          <button class="counter-nav-btn" :disabled="total === 0" title="Next card" @click="emit('next')">&#8250;</button>
        </div>
        <span class="subtitle-rule" aria-hidden="true" />
        <!-- How well this card is known; "New" until it's first studied. The
             session's studied/new totals sit with the strength bar below. -->
        <span class="strength-pill" :class="`strength-${strength}`" :title="strength === 'new' ? 'This card hasn\'t been studied yet' : 'How well you know this card'">
          {{ STRENGTH_TIER_META[strength].label }}
        </span>
      </div>
    </div>
    <div class="header-actions">
      <v-btn v-if="editing" variant="tonal" color="primary" size="small" @click="emit('done')">Done</v-btn>
      <template v-else>
        <!-- Always visible, phone included: it's a way of studying, not an edit. -->
        <!-- One click starts it, another stops it; starting again picks up on this card. -->
        <!-- While it runs, a thin ring around it fills with the time left on
             this side, and fades while it waits for you. -->
        <span v-if="hasItem" class="present-btn" :class="{ 'is-held': presentHeld }">
          <v-btn
            :class="{ 'toggle-active': presenting }"
            :icon="presenting ? 'mdi-pause' : 'mdi-presentation-play'"
            variant="text"
            :title="presenting ? (presentHeld ? 'Waiting for you · click to stop (P)' : 'Presenting · click to stop (P)') : 'Presentation mode: cards play by themselves (P)'"
            @click="emit('toggle-present')"
          />
          <svg v-if="presenting" class="present-ring" viewBox="0 0 48 48" aria-hidden="true">
            <circle class="present-ring__track" cx="24" cy="24" r="22.5" />
            <circle
              class="present-ring__fill"
              cx="24"
              cy="24"
              r="22.5"
              :stroke-dasharray="RING"
              :stroke-dashoffset="RING * (1 - presentProgress)"
            />
          </svg>
        </span>
        <v-btn class="header-edit-btn" icon="mdi-plus" variant="text" title="Add question" @click="emit('add')" />
        <template v-if="hasItem">
          <v-btn
            class="header-edit-btn"
            :class="{ 'toggle-active': chatOpen }"
            icon="mdi-chat-question-outline"
            variant="text"
            title="Ask AI about this card"
            @click="emit('toggle-chat')"
          />
        </template>
        <v-btn
          class="header-edit-btn"
          :class="{ 'toggle-active': codeOpen }"
          icon="mdi-code-braces"
          variant="text"
          title="Code scratchpad (K)"
          @click="emit('toggle-code')"
        />
        <template v-if="hasItem">
          <!-- Card edits sit apart from the study tools; their colors show only on hover. -->
          <span class="header-edit-btn actions-rule" aria-hidden="true" />
          <v-btn class="header-edit-btn" icon="mdi-pencil-outline" variant="text" title="Edit card" @click="emit('edit')" />
          <v-btn class="header-edit-btn hover-warning" icon="mdi-eye-off-outline" variant="text" title="Exclude from study" @click="emit('exclude')" />
          <v-btn class="header-edit-btn hover-error" icon="mdi-delete-outline" variant="text" title="Delete card" @click="emit('delete')" />
        </template>
        <!-- On a phone the buttons above don't fit; they live in this menu. -->
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" class="header-more-btn" icon="mdi-dots-vertical" variant="text" title="More" />
          </template>
          <v-list density="compact" min-width="230">
            <v-list-item prepend-icon="mdi-plus" title="Add question" @click="emit('add')" />
            <v-list-item
              v-if="hasItem"
              prepend-icon="mdi-chat-question-outline"
              title="Ask AI about this card"
              @click="emit('toggle-chat')"
            />
            <v-list-item prepend-icon="mdi-code-braces" title="Code scratchpad" @click="emit('toggle-code')" />
            <template v-if="hasItem">
              <v-divider class="my-1" />
              <v-list-item prepend-icon="mdi-pencil-outline" title="Edit card" @click="emit('edit')" />
              <v-list-item
                prepend-icon="mdi-eye-off-outline"
                title="Exclude from study"
                base-color="warning"
                @click="emit('exclude')"
              />
              <v-list-item prepend-icon="mdi-delete-outline" title="Delete card" base-color="error" @click="emit('delete')" />
            </template>
          </v-list>
        </v-menu>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { STRENGTH_TIER_META, type StrengthTier } from '@/utils/strength'
const props = defineProps<{
  currentIndex: number
  total: number
  strength: StrengthTier
  editing: boolean
  hasItem: boolean
  chatOpen: boolean
  codeOpen: boolean
  presenting: boolean
  /** 0..1 through the side on screen while presenting. */
  presentProgress: number
  /** Presenting, but waiting while you rate, chat, edit… */
  presentHeld: boolean
}>()

const RING = 2 * Math.PI * 22.5

const emit = defineEmits<{
  prev: []
  next: []
  /** Zero-based index of the card to jump to. */
  jump: [index: number]
  add: []
  'toggle-chat': []
  'toggle-code': []
  'toggle-present': []
  edit: []
  done: []
  delete: []
  exclude: []
}>()

// The counter doubles as a "jump to card" field: it shows the current position
// and, on Enter or blur, jumps to whatever number was typed.
const jumpInput = ref('1')
watch(() => props.currentIndex, index => {
  jumpInput.value = String(index + 1)
}, { immediate: true })

const submitJump = (e: Event) => {
  const target = Number(jumpInput.value)
  if (!Number.isInteger(target) || props.total === 0) {
    jumpInput.value = String(props.currentIndex + 1)
    return
  }
  const index = Math.min(Math.max(target, 1), props.total) - 1
  jumpInput.value = String(index + 1)
  emit('jump', index)
  if (e.type === 'keydown') (e.target as HTMLInputElement).blur()
}
</script>

<style scoped>
.header-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.header-center {
  min-width: 0;
  flex: 1;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

/* Quiet icons: muted at rest, full strength on hover. */
.header-actions :deep(.v-btn--icon) {
  width: 40px;
  height: 40px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  transition: color 0.2s, background 0.2s;
}

.header-actions :deep(.v-btn--icon .v-icon) {
  font-size: 21px;
}

.header-actions :deep(.v-btn--icon:hover) {
  color: rgba(var(--v-theme-on-surface), 0.9);
}

.header-actions :deep(.v-btn--icon.hover-warning:hover) {
  color: rgb(var(--v-theme-warning));
}

.header-actions :deep(.v-btn--icon.hover-error:hover) {
  color: rgb(var(--v-theme-error));
}

.actions-rule {
  width: 1px;
  height: 20px;
  margin: 0 8px;
  background: rgba(var(--v-theme-on-surface), 0.12);
}

.present-btn {
  position: relative;
  display: inline-flex;
}

.present-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
  pointer-events: none;
}

.present-ring circle {
  fill: none;
  stroke-width: 1.5;
}

.present-ring__track {
  stroke: rgba(var(--v-theme-primary), 0.15);
}

.present-ring__fill {
  stroke: rgba(var(--v-theme-primary), 0.7);
  stroke-linecap: round;
  transition: stroke-dashoffset 0.1s linear, opacity 0.3s;
}

.present-btn.is-held .present-ring__fill {
  opacity: 0.3;
}

.header-actions :deep(.v-btn--icon.toggle-active) {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
}

.study-subtitle {
  font-size: 0.92rem;
  color: rgba(var(--v-theme-on-surface), 0.75);
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.subtitle-rule {
  width: 1px;
  height: 14px;
  background: rgba(var(--v-theme-on-surface), 0.12);
}

.counter-nav {
  display: flex;
  align-items: center;
  gap: 2px;
}

.counter-nav-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0 0 3px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.4);
  cursor: pointer;
  font-size: 22px;
  font-weight: 300;
  line-height: 1;
  transition: background 0.2s, color 0.2s;
  font-family: inherit;
}

.counter-nav-btn:hover:not(:disabled) {
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.85);
}

.counter-nav-btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.counter-input {
  width: 32px;
  border: 1px solid transparent;
  border-radius: 6px;
  text-align: right;
  font-size: 15px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.92);
  font-variant-numeric: tabular-nums;
  background: transparent;
  padding: 1px 2px;
  font-family: inherit;
  appearance: textfield;
  -moz-appearance: textfield;
}

.counter-input::-webkit-outer-spin-button,
.counter-input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.counter-input:hover,
.counter-input:focus {
  border-color: rgba(var(--v-theme-on-surface), 0.18);
  outline: none;
  background: rgb(var(--v-theme-surface));
}

.counter-sep,
.counter-total {
  font-size: 15px;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-variant-numeric: tabular-nums;
}

.counter-total {
  margin-right: 2px;
}

.strength-pill {
  font-size: 0.82rem;
  font-weight: 600;
  padding: 2px 10px;
  border-radius: 999px;
  letter-spacing: 0.02em;
  border: 1px solid currentColor;
  white-space: nowrap;
}

.strength-new {
  color: rgba(var(--v-theme-masteryNew), 0.95);
  border-color: rgba(var(--v-theme-masteryNew), 0.35);
  background: rgba(var(--v-theme-masteryNew), 0.06);
}

.strength-weak {
  color: rgba(var(--v-theme-masteryWeak), 0.9);
  border-color: rgba(var(--v-theme-masteryWeak), 0.35);
  background: rgba(var(--v-theme-masteryWeak), 0.06);
}

.strength-fair {
  color: rgba(var(--v-theme-masteryFair), 0.9);
  border-color: rgba(var(--v-theme-masteryFair), 0.35);
  background: rgba(var(--v-theme-masteryFair), 0.06);
}

.strength-good {
  color: rgba(var(--v-theme-masteryGood), 0.9);
  border-color: rgba(var(--v-theme-masteryGood), 0.35);
  background: rgba(var(--v-theme-masteryGood), 0.06);
}

.strength-mastered {
  color: rgba(var(--v-theme-masteryMastered), 0.9);
  border-color: rgba(var(--v-theme-masteryMastered), 0.35);
  background: rgba(var(--v-theme-masteryMastered), 0.06);
}

/* Only on a phone, where it stands in for the buttons. */
.header-more-btn {
  display: none;
}

@media (max-width: 600px) {
  .study-subtitle {
    font-size: 0.72rem;
    gap: 8px;
  }

  .subtitle-rule {
    display: none;
  }

  .strength-pill {
    font-size: 0.65rem;
    padding: 1px 7px;
  }

  /* The ⋮ menu takes over these actions. */
  .header-edit-btn {
    display: none;
  }

  .header-more-btn {
    display: inline-flex;
  }
}
</style>
