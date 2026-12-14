// One list of what the current screen can do. Every way of asking (keys, voice,
// later a wristband or a switch) looks a command up here instead of keeping its
// own copy, so an action added once works from all of them.
import { shallowRef, type Ref } from 'vue'

export interface Command {
  id: string
  /** What it does, in a few words: the help dialog and the voice feedback show it. */
  label: string
  /** KeyboardEvent.key values; single characters in lower case. */
  keys?: string[]
  /** Things to say, Spanish and English. Matched whole, accents and case ignored. */
  phrases?: string[]
  /** Fires even while typing in a field (Escape). */
  whileTyping?: boolean
  /** Off right now (no card, a dialog owns the keyboard…). Defaults to on. */
  enabled?: () => boolean
  /** Return false when there was nothing to do, so the key goes back to the browser. */
  run: () => boolean | void
  /**
   * For a spoken command that carries a value ("go to 3"): given the
   * normalized utterance, what it does, or null when it isn't this command.
   */
  spoken?: (said: string) => { label: string; run: () => boolean | void } | null
  /** What to say for a `spoken` command, for the help dialog ("go to 3"). */
  examples?: string[]
}

const groups = shallowRef<Command[][]>([])

/** Every registered command, the latest screen's first. */
export const activeCommands: Readonly<Ref<Command[][]>> = groups

const allCommands = (): Command[] => groups.value.flat()
const isOn = (c: Command) => c.enabled?.() ?? true

/** Adds a screen's commands; call the returned function to take them away again. */
export function registerCommands(commands: Command[]): () => void {
  groups.value = [commands, ...groups.value]
  return () => { groups.value = groups.value.filter(g => g !== commands) }
}

export const normalizeKey = (key: string) => (key.length === 1 ? key.toLowerCase() : key)

/** The enabled command bound to this key, if any. */
export function commandForKey(key: string, typing = false): Command | null {
  const k = normalizeKey(key)
  return allCommands().find(c => c.keys?.includes(k) && (!typing || c.whileTyping) && isOn(c)) ?? null
}

// Polite padding people add around a command; it shouldn't stop a match.
const FILLER = new Set(['por', 'favor', 'please', 'ok', 'okay', 'vale', 'dale', 'eh', 'em', 'um', 'uh', 'a', 'ver'])

/** Lower case, no accents, no punctuation, single spaces. */
export const normalizeSpeech = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')

const withoutFiller = (text: string) => text.split(' ').filter(w => !FILLER.has(w)).join(' ')

/**
 * The command a spoken utterance asks for. The whole utterance must be the
 * phrase (filler aside): saying an answer out loud that merely contains "bien"
 * must not rate the card.
 */
export function matchPhrase(utterance: string, commands: Command[]): Command | null {
  const said = normalizeSpeech(utterance)
  const bare = withoutFiller(said)
  for (const c of commands) {
    if (!isOn(c)) continue
    const spoken = c.spoken?.(said)
    if (spoken) return { ...c, ...spoken }
    for (const p of c.phrases ?? []) {
      const phrase = normalizeSpeech(p)
      if (phrase === said || phrase === bare) return c
    }
  }
  return null
}

/** Runs the command a phrase names, among the registered ones. */
export function runPhrase(utterance: string): Command | null {
  const c = matchPhrase(utterance, allCommands())
  if (c) c.run()
  return c
}
