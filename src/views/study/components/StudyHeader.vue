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
        <!-- Right-click (long-press on a phone) sets the pace; nothing else to configure. -->
        <span
          v-if="hasItem"
          class="present-btn"
          :class="{ 'is-held': presentHeld }"
          @contextmenu.prevent="paceMenu = true"
        >
          <v-btn
            :class="{ 'toggle-active': presenting }"
            :icon="presenting ? 'mdi-pause' : 'mdi-presentation-play'"
            variant="text"
            :title="presenting ? (presentHeld ? 'Waiting for you · click to stop (P) · right-click for pace' : 'Presenting · click to stop (P) · right-click for pace') : 'Presentation mode (P) · right-click for pace'"
            @click="emit('toggle-present')"
          />
          <v-menu v-model="paceMenu" activator="parent" :open-on-click="false" location="bottom end" offset="6">
            <div class="pace-menu">
              <span class="pace-label">Pace</span>
              <div class="pace-options">
                <button
                  v-for="p in PRESENT_PACES"
                  :key="p"
                  class="pace-option"
                  :class="{ 'is-on': p === presentPace }"
                  @click="emit('update:presentPace', p); paceMenu = false"
                >
                  {{ p }}×
                </button>
              </div>
            </div>
          </v-menu>
          <!-- Two half-rings turned by CSS transforms: the browser animates them
               off the main thread, so the answer's rendering can't make them stutter. -->
          <span
            v-if="presenting"
            :key="presentRingKey"
            class="present-ring"
            :style="{ '--ring-dur': `${presentDuration}ms`, '--ring-delay': `${-presentRingOffset}ms` }"
            aria-hidden="true"
          >
            <span class="ring-half ring-half--right"><span class="ring-sweep"><span class="ring-clip"><span class="ring-arc" /></span></span></span>
            <span class="ring-half ring-half--left"><span class="ring-sweep"><span class="ring-clip"><span class="ring-arc" /></span></span></span>
          </span>
        </span>
        <!-- Voice commands: say "siguiente", "voltear", "bien"… Phone included,
             where hands-free matters most. What it heard shows (and is read
             out by screen readers) for a moment underneath. -->
        <span v-if="voiceSupported" class="voice-btn">
          <v-btn
            :class="{ 'toggle-active': listening }"
            :icon="listening ? 'mdi-microphone' : 'mdi-microphone-outline'"
            variant="text"
            :aria-pressed="listening"
            :title="listening ? 'Listening · click to stop (V)' : 'Voice commands (V)'"
            @click="toggleListening"
          />
          <span class="voice-heard" :class="{ 'is-shown': voiceMessage }" role="status">{{ voiceMessage }}</span>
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
import { onUnmounted, ref, watch } from 'vue'
import { heard, listening, toggleListening, voiceError, voiceSupported } from '@/shared/commands/voice'
import { STRENGTH_TIER_META, type StrengthTier } from '@/utils/strength'
import { PRESENT_PACES } from '../composables/usePresentation'
const props = defineProps<{
  currentIndex: number
  total: number
  strength: StrengthTier
  editing: boolean
  hasItem: boolean
  chatOpen: boolean
  codeOpen: boolean
  presenting: boolean
  /** Milliseconds the side on screen lasts while presenting. */
  presentDuration: number
  /** Changes whenever the ring must start over. */
  presentRingKey: number
  /** Milliseconds already spent on this side when the ring (re)starts. */
  presentRingOffset: number
  /** Presenting, but waiting while you rate, chat, edit… */
  presentHeld: boolean
  /** Presentation speed multiplier, one of PRESENT_PACES. */
  presentPace: number
}>()

const paceMenu = ref(false)

// What the microphone heard, shown for a few seconds: "“siguiente” · Next card".
const voiceMessage = ref('')
let voiceTimer: ReturnType<typeof setTimeout> | undefined
const showVoice = (message: string) => {
  voiceMessage.value = message
  clearTimeout(voiceTimer)
  voiceTimer = setTimeout(() => { voiceMessage.value = '' }, 3000)
}
// Speech that isn't a command is ignored quietly: flagging every phrase
// ("not a command") felt like being told off while talking.
watch(heard, h => { if (h?.label) showVoice(`“${h.text}” · ${h.label}`) })
watch(voiceError, e => { if (e) showVoice(e) })
watch(listening, on => showVoice(on ? 'Listening…' : 'Voice off'))
onUnmounted(() => clearTimeout(voiceTimer))

const emit = defineEmits<{
  prev: []
  next: []
  /** Zero-based index of the card to jump to. */
  jump: [index: number]
  add: []
  'toggle-chat': []
  'toggle-code': []
  'toggle-present': []
  'update:presentPace': [pace: number]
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

/* The ring fills clockwise from the top. Each half of the box shows the
   opposite half-ring swinging into it: the right side over the first half of
   the time, the left over the second. */
.present-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px rgba(var(--v-theme-primary), 0.15);
  pointer-events: none;
}

.ring-half,
.ring-clip {
  position: absolute;
  top: 0;
  width: 50%;
  height: 100%;
  overflow: hidden;
}

.ring-sweep,
.ring-arc {
  position: absolute;
  top: 0;
  width: 200%;
  height: 100%;
}

.ring-half--right { left: 50%; }
.ring-half--left { left: 0; }

.ring-half--right .ring-sweep { left: -100%; animation-name: ring-right; }
.ring-half--left .ring-sweep { left: 0; animation-name: ring-left; }

.ring-half--right .ring-clip { left: 0; }
.ring-half--left .ring-clip { left: 50%; }

.ring-half--right .ring-arc { left: 0; }
.ring-half--left .ring-arc { left: -100%; }

.ring-sweep {
  animation-duration: var(--ring-dur);
  animation-delay: var(--ring-delay);
  animation-timing-function: linear;
  animation-fill-mode: both;
  will-change: transform;
}

.ring-arc {
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px rgba(var(--v-theme-primary), 0.75);
  transition: opacity 0.3s;
}

@keyframes ring-right {
  0% { transform: rotate(0deg); }
  50%, 100% { transform: rotate(180deg); }
}

@keyframes ring-left {
  0%, 50% { transform: rotate(0deg); }
  100% { transform: rotate(180deg); }
}

.present-btn.is-held .ring-sweep {
  animation-play-state: paused;
}

.present-btn.is-held .ring-arc {
  opacity: 0.3;
}

.pace-menu {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px 6px 12px;
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.25);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.pace-label {
  font-size: 0.8rem;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.pace-options {
  display: flex;
  gap: 2px;
}

.pace-option {
  min-width: 40px;
  padding: 4px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.8);
  font: inherit;
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}

.pace-option:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.pace-option.is-on {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.12);
  font-weight: 600;
}

.header-actions :deep(.v-btn--icon.toggle-active) {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
}

.voice-btn {
  position: relative;
  display: inline-flex;
}

.voice-heard {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 4px;
  padding: 3px 9px;
  border-radius: 6px;
  white-space: nowrap;
  font-size: 0.82rem;
  background: rgb(var(--v-theme-surface-variant));
  color: rgb(var(--v-theme-on-surface-variant));
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s;
  z-index: 5;
}

.voice-heard.is-shown {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .voice-heard { transition: none; }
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
