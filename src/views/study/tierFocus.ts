import { STRENGTH_TIERS, type StrengthTier } from '@/utils/strength'

/** The tiers from one end of a drag to the other, in scale order whichever way it went. */
export const tierSpan = (from: StrengthTier, to: StrengthTier): StrengthTier[] => {
  const [a, b] = [STRENGTH_TIERS.indexOf(from), STRENGTH_TIERS.indexOf(to)]
  return STRENGTH_TIERS.slice(Math.min(a, b), Math.max(a, b) + 1)
}

/**
 * What picking `span` means for the session: the tiers to focus on, null for
 * every card (the span leaves none out), or undefined when it holds no cards
 * and the pick should be ignored.
 */
export const focusForSpan = (
  span: StrengthTier[],
  counts: Record<StrengthTier, number>
): StrengthTier[] | null | undefined => {
  if (!span.some(t => counts[t] > 0)) return undefined
  return STRENGTH_TIERS.some(t => counts[t] > 0 && !span.includes(t)) ? span : null
}
