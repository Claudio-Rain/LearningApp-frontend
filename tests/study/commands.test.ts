import { describe, it, expect, vi, afterEach } from 'vitest'
import { commandForKey, matchPhrase, normalizeSpeech, registerCommands, runPhrase } from '@/shared/commands/registry'
import { spokenCardNumber, studyCommands } from '@/views/study/composables/useStudyCommands'
import { EASE } from '@/views/study/ratings'

const handlers = (state: { flipped?: boolean; blocked?: boolean; item?: boolean } = {}) => ({
  closeTopPanel: vi.fn(() => false),
  isBlocked: () => !!state.blocked,
  hasItem: () => state.item ?? true,
  isFlipped: () => !!state.flipped,
  toggleChat: vi.fn(),
  toggleCode: vi.fn(),
  togglePresent: vi.fn(),
  toggleVoice: vi.fn(),
  flip: vi.fn(),
  prev: vi.fn(),
  next: vi.fn(),
  rate: vi.fn(),
  exclude: vi.fn(),
  total: () => 6,
  goTo: vi.fn()
})

let cleanup: (() => void) | undefined
afterEach(() => { cleanup?.(); cleanup = undefined })

describe('normalizeSpeech', () => {
  it('drops accents, case and punctuation', () => {
    expect(normalizeSpeech('  ¡Muy Difícil!  ')).toBe('muy dificil')
    expect(normalizeSpeech('Ya la sé.')).toBe('ya la se')
  })
})

describe('voice phrases', () => {
  it('matches a whole utterance, filler aside', () => {
    const h = handlers({ flipped: true })
    const cmds = studyCommands(h)
    expect(matchPhrase('Siguiente', cmds)?.id).toBe('card.next')
    expect(matchPhrase('siguiente por favor', cmds)?.id).toBe('card.next')
    expect(matchPhrase('Muy difícil', cmds)?.id).toBe('rate.veryHard')
    expect(matchPhrase('difícil', cmds)?.id).toBe('rate.hard')
    expect(matchPhrase('next', cmds)?.id).toBe('card.next')
  })

  it("doesn't fire on an answer that merely contains a command word", () => {
    const cmds = studyCommands(handlers({ flipped: true }))
    expect(matchPhrase('está bien escrito el verbo', cmds)).toBeNull()
    expect(matchPhrase('la siguiente palabra', cmds)).toBeNull()
  })

  it('rates only a flipped card', () => {
    expect(matchPhrase('bien', studyCommands(handlers({ flipped: false })))).toBeNull()
    const h = handlers({ flipped: true })
    cleanup = registerCommands(studyCommands(h))
    expect(runPhrase('Bien')?.id).toBe('rate.good')
    expect(h.rate).toHaveBeenCalledWith(EASE.good)
  })

  it('stays quiet while a dialog owns the screen', () => {
    expect(matchPhrase('siguiente', studyCommands(handlers({ blocked: true })))).toBeNull()
  })
})

describe('go to and exclude', () => {
  it('reads the card number in Spanish and English, digits or words', () => {
    for (const [said, n] of [['go to 3', 3], ['goto three', 3], ['ir a la 2', 2], ['ve a la tarjeta tres', 3],
      ['tarjeta 5', 5], ['card twelve', 12], ['go to 1 please', 1]] as const)
      expect(spokenCardNumber(normalizeSpeech(said))).toBe(n)
  })

  it("doesn't jump on a bare number or an answer", () => {
    expect(spokenCardNumber('tres')).toBeNull()
    expect(spokenCardNumber('ir a la playa')).toBeNull()
  })

  it('goes to the card said, only if it exists', () => {
    const h = handlers()
    cleanup = registerCommands(studyCommands(h))
    expect(runPhrase('Go to 3')?.label).toBe('Card 3')
    expect(h.goTo).toHaveBeenCalledWith(2)
    expect(runPhrase('go to 9')).toBeNull()
  })

  it('excludes the current card', () => {
    const h = handlers()
    cleanup = registerCommands(studyCommands(h))
    expect(runPhrase('Excluir')?.id).toBe('card.exclude')
    expect(h.exclude).toHaveBeenCalled()
  })
})

describe('keys', () => {
  it('route through the same commands', () => {
    const h = handlers({ flipped: true })
    cleanup = registerCommands(studyCommands(h))
    commandForKey('ArrowRight')?.run()
    expect(h.next).toHaveBeenCalled()
    expect(commandForKey('3')?.id).toBe('rate.good')
    expect(commandForKey('C')?.id).toBe('panel.chat')
  })

  it('only Escape works while typing', () => {
    cleanup = registerCommands(studyCommands(handlers()))
    expect(commandForKey('Escape', true)?.id).toBe('panel.close')
    expect(commandForKey('c', true)).toBeNull()
  })

  it('C does nothing without a card, so the key stays the browser\'s', () => {
    cleanup = registerCommands(studyCommands(handlers({ item: false })))
    expect(commandForKey('c')).toBeNull()
  })

  it('unregistering removes the screen\'s commands', () => {
    const off = registerCommands(studyCommands(handlers()))
    off()
    expect(commandForKey('ArrowRight')).toBeNull()
  })
})
