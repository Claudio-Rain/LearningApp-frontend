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
  /** Leave the current card out of study, straight away (voice has no dialog to click). */
  exclude: () => void
  /** Cards in this session, for "go to N". */
  total: () => number
  /** Zero-based. */
  goTo: (index: number) => void
}

// Numbers people say instead of digits, Spanish and English.
const NUMBER_WORDS: Record<string, number> = Object.fromEntries([
  ...['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece',
    'catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'].map((w, i) => [w, i + 1]),
  ...['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
    'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'].map((w, i) => [w, i + 1]),
  ['una', 1], ['primera', 1], ['first', 1], ['too', 2], ['for', 4],
])
const POLITE = /\s+(por favor|please|ok|okay|vale|dale)$/
// "go to 3", "ir a la 3", "ve a la tarjeta tres", "card 3", "tarjeta tres".
// A bare number isn't enough: saying an answer like "tres" must not jump.
const GO_TO = /^(?:(?:go to|goto|go|ir a|ve a|anda a|vamos a|vete a)\s+(?:la\s+|el\s+|the\s+)?(?:card\s+|tarjeta\s+|carta\s+|numero\s+|number\s+)?|(?:card|tarjeta|carta|numero|number)\s+)(\w+)$/

/** The card number in a "go to N" utterance (normalized), or null. */
export function spokenCardNumber(said: string): number | null {
  const m = GO_TO.exec(said.replace(POLITE, ''))
  if (!m) return null
  const n = /^\d+$/.test(m[1]!) ? Number(m[1]) : NUMBER_WORDS[m[1]!]
  return n ?? null
}

// Typing inside an input, a textarea or CodeMirror (a contenteditable the tag
// check can't see) must not flip or change the card.
const isTypingTarget = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null
  if (el?.closest('.cm-editor')) return true
  // MATH-FIELD: the Study math sheet (MathLive); its keys come out of a shadow root.
  return el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'MATH-FIELD'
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
    { id: 'card.exclude', label: 'Exclude this card', phrases: ['excluir', 'excluirla', 'excluyela', 'excluir tarjeta', 'exclude', 'exclude card', 'exclude this card'], enabled: withCard, run: h.exclude },
    {
      id: 'card.goTo', label: 'Go to card N', examples: ['ir a la 3', 'go to 3'], enabled: free, run: () => false,
      spoken: said => {
        const n = spokenCardNumber(said)
        if (n === null || n < 1 || n > h.total()) return null
        return { label: `Card ${n}`, run: () => h.goTo(n - 1) }
      },
    },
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
