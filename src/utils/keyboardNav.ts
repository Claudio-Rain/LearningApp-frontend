// Shared rules for keyboard navigation outside the study screen.

/** Typing in a field, the card editor (contenteditable) or CodeMirror must never navigate. */
export const isTypingTarget = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null
  if (!el || !el.tagName) return false
  if (el.isContentEditable || el.closest?.('.cm-editor, [contenteditable="true"]')) return true
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
}

/** A Vuetify dialog or menu is open: it owns the keyboard. */
export const isOverlayOpen = (): boolean => !!document.querySelector('.v-overlay--active')

export type NavAction = 'next' | 'prev' | 'nextGroup' | 'prevGroup'

/**
 * ↓ / J next, ↑ / K previous; with Alt, the next / previous group (collection).
 * Any other modifier (Ctrl, Cmd, Shift) leaves the key to the browser.
 */
export const navAction = (e: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>): NavAction | null => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return null
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
  const down = key === 'ArrowDown' || key === 'j'
  const up = key === 'ArrowUp' || key === 'k'
  if (!down && !up) return null
  if (e.altKey) return down ? 'nextGroup' : 'prevGroup'
  return down ? 'next' : 'prev'
}

/** The item `step` places away from `currentId` in `ids`, or null at either end. */
export const stepThrough = (ids: readonly string[], currentId: string | undefined, step: 1 | -1): string | null => {
  if (!ids.length) return null
  const at = currentId ? ids.indexOf(currentId) : -1
  if (at < 0) return ids[step > 0 ? 0 : ids.length - 1]!
  return ids[at + step] ?? null
}
