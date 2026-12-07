import { describe, expect, it } from 'vitest'
import { parseAnswerLine } from '@/utils/shareCover'

describe('parseAnswerLine', () => {
  it('splits a short term from its explanation', () => {
    expect(parseAnswerLine('stdio: local server, no network')).toEqual({
      takeaway: false, term: 'stdio:', rest: 'local server, no network',
    })
  })

  it('keeps a Persian term whole', () => {
    expect(parseAnswerLine('Salâm — سلام: the everyday hello').term).toBe('Salâm — سلام:')
  })

  it('finds a Persian term', () => {
    expect(parseAnswerLine('جرم مولی: وزن یک مول از یک ماده، به گرم')).toEqual({
      takeaway: false, term: 'جرم مولی:', rest: 'وزن یک مول از یک ماده، به گرم',
    })
  })

  it('marks a → line as the takeaway', () => {
    expect(parseAnswerLine('→ Pick the transport by where it runs')).toEqual({
      takeaway: true, rest: 'Pick the transport by where it runs',
    })
  })

  it('does not take a clause before a colon for a term', () => {
    expect(parseAnswerLine('enum for closed sets; strict: true').term).toBeUndefined()
    expect(parseAnswerLine('The client sends initialize and then lists: tools').term).toBeUndefined()
  })
})
