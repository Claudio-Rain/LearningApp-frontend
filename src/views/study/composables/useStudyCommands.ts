import { onMounted, onUnmounted } from 'vue'
import { commandForKey, registerCommands, type Command } from '@/shared/commands/registry'
import { EASE } from '../ratings'

interface Handlers {
  /** Close the top open panel; false when none was open. */
  closeTopPanel: () => boolean
  /** True while a dialog or the editor owns the keyboard. */
  isBlocked: () => boolean
  hasItem: () => boolean
  isFlipped: () => boolean
  toggleChat: () => void
  toggleCode: () => void
  togglePresent: () => void
  toggleVoice: () => void
  flip: () => void
  prev: () => void
  next: () => void
  rate: (ease: number) => void
}

// Typing inside an input, a textarea or CodeMirror (a contenteditable the tag
// check can't see) must not flip or change the card.
const isTypingTarget = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null
  if (el?.closest('.cm-editor')) return true
  return el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA'
}

/**
 * Everything the study screen can do, for keys and voice alike: Escape closes a
 * panel, C chat, K scratchpad, P presentation, V voice, Enter/Space flip,
 * arrows navigate, and number keys rate a flipped card.
 */
export function studyCommands(h: Handlers): Command[] {
  const free = () => !h.isBlocked()
  const withCard = () => free() && h.hasItem()
  const rating = () => withCard() && h.isFlipped()
  const rate = (ease: number) => () => h.rate(ease)

  return [
    { id: 'panel.close', label: 'Close the open panel', keys: ['Escape'], phrases: ['cerrar', 'close'], whileTyping: true, run: h.closeTopPanel },
    { id: 'card.flip', label: 'Flip the card', keys: ['Enter', ' '], phrases: ['voltear', 'girar', 'dar vuelta', 'respuesta', 'mostrar respuesta', 'flip', 'show answer', 'answer'], enabled: free, run: h.flip },
    { id: 'card.next', label: 'Next card', keys: ['ArrowRight'], phrases: ['siguiente', 'next'], enabled: free, run: h.next },
    { id: 'card.prev', label: 'Previous card', keys: ['ArrowLeft'], phrases: ['anterior', 'atrás', 'previous', 'back'], enabled: free, run: h.prev },
    { id: 'rate.veryHard', label: 'Rate: very hard', keys: ['1'], phrases: ['muy difícil', 'no sé', 'ni idea', 'very hard', "don't know"], enabled: rating, run: rate(EASE.veryHard) },
    { id: 'rate.hard', label: 'Rate: hard', keys: ['2'], phrases: ['difícil', 'hard'], enabled: rating, run: rate(EASE.hard) },
    { id: 'rate.good', label: 'Rate: good', keys: ['3'], phrases: ['bien', 'bueno', 'good'], enabled: rating, run: rate(EASE.good) },
    { id: 'rate.easy', label: 'Rate: easy', keys: ['4'], phrases: ['fácil', 'easy'], enabled: rating, run: rate(EASE.easy) },
    { id: 'rate.reset', label: 'Start this card over', keys: ['0'], phrases: ['reiniciar', 'desde cero', 'reset'], enabled: rating, run: rate(EASE.reset) },
    { id: 'rate.learned', label: 'Mark as learned', keys: ['9'], phrases: ['aprendida', 'ya la sé', 'learned'], enabled: rating, run: rate(EASE.learned) },
    { id: 'panel.chat', label: 'Chat about the card', keys: ['c'], phrases: ['chat', 'preguntar', 'ask'], enabled: withCard, run: h.toggleChat },
    { id: 'panel.code', label: 'Code scratchpad', keys: ['k'], phrases: ['código', 'code'], enabled: free, run: h.toggleCode },
    { id: 'present.toggle', label: 'Presentation mode', keys: ['p'], phrases: ['presentar', 'presentación', 'present'], enabled: withCard, run: h.togglePresent },
    { id: 'voice.toggle', label: 'Voice commands on / off', keys: ['v'], phrases: ['dejar de escuchar', 'stop listening'], run: h.toggleVoice },
  ]
}

/** Registers the study commands while the screen is up, and routes keys to them. */
export function useStudyCommands(h: Handlers) {
  const unregister = registerCommands(studyCommands(h))

  const onKeydown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const command = commandForKey(e.key, isTypingTarget(e.target))
    if (!command) return
    if (command.run() !== false) e.preventDefault()
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onUnmounted(() => {
    window.removeEventListener('keydown', onKeydown)
    unregister()
  })
}
