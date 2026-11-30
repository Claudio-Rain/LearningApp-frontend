// One syntax-highlighting instance for every editor and viewer.
//
// `common` (37 languages) plus the few others the cards actually use. Registering
// lowlight's `all` (~190 languages) put ~1.5 MB of highlight.js into the card panel
// chunk; this set covers every language found in the content (Nov 2026). Languages
// highlight.js has no grammar for (kql, dax, hcl, bicep, redis) render as plain text
// either way. Add a language here if a new card needs it.
import { common, createLowlight } from 'lowlight'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import http from 'highlight.js/lib/languages/http'
import powershell from 'highlight.js/lib/languages/powershell'
import properties from 'highlight.js/lib/languages/properties'

export const lowlight = createLowlight({ ...common, dockerfile, http, powershell, properties })
