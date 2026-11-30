// KaTeX with the mhchem extension, so chemistry renders inside any formula:
//   \ce{2H2 + O2 -> 2H2O}, \ce{Fe^3+}, \ce{CO2(g)}, \ce{A <=> B}, \pu{6.022e23 mol^-1}
// Import katex from here, not from 'katex', so every renderer gets \ce and \pu.
import katex from 'katex'
import 'katex/contrib/mhchem'

export default katex
