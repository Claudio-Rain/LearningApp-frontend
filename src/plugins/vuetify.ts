// src/plugins/vuetify.ts
import 'vuetify/styles'
import { createVuetify } from 'vuetify'
// Components and directives are not registered here: vite-plugin-vuetify
// imports each one where a template uses it, so only those reach the bundle.
// <v-app> renders the `v-layout` classes without importing their CSS (it lives
// with VLayout, which no template uses), so that file is pulled in by hand.
import 'vuetify/lib/components/VLayout/VLayout.css'
import { aliases, mdi } from 'vuetify/iconsets/mdi'
// Only the icons the app uses (scripts/subset-icons.py), not all ~7,000:
// the full set was 800 KB to load and parse on every launch.
import '@/assets/icons/mdi-subset.css'
import { initialThemeName } from '@/shared/composables/useAppTheme'
import { isTouchScreen } from '@/utils/touch'

// Code blocks stay light-ink-on-dark-paper in BOTH themes, so this pair is
// absolute rather than semantic: `darkColor` is always the dark ink, and
// `lightColor` always the light paper. Consumers use them in both directions
// (the editor's <pre> is light-on-dark, CodeBlock's language chip is
// dark-on-light on top of it), which is why they must resolve to the same
// values under either theme.
const inkPaper = {
  darkColor: '#2e2b29',
  lightColor: '#ffffff',
}

// The mastery scale is one concept rendered three ways — as badge text, as
// muted distribution-bar fills, and as chart series — and each rendering needs
// its own lightness ramp. Hence parallel token families rather than one set
// reused at different opacities. The families are keyed by the tier names in
// `@/utils/strength` (new/weak/fair/good/mastered), which maps each tier to its
// token in all three; don't add a step here without adding it there.
const light = {
  ...inkPaper,

  // Badge text, read against a 15%-tinted background of the same hue.
  masteryNew: '#1976D2',
  masteryWeak: '#D32F2F',
  masteryFair: '#E65100',
  masteryGood: '#2E7D32',
  masteryMastered: '#6A1B9A',

  // Distribution-bar fills, muted so a full-width bar is not overbearing.
  barNew: '#b6c2c9',
  barWeak: '#ef8380',
  barFair: '#f5b266',
  barGood: '#83c588',
  barMastered: '#b98cc9',

  // Score scale shared by the Highcharts plot lines and Study Options chips.
  scaleNew: '#BDBDBD',
  scaleWeak: '#F44336',
  scaleFair: '#FF9800',
  scaleGood: '#8BC34A',
  scaleMastered: '#4CAF50',

  // Plot-line label text, a notch darker than the line it annotates.
  scaleWeakText: '#F44336',
  scaleFairText: '#EF6C00',
  scaleGoodText: '#689F38',
  scaleMasteredText: '#388E3C',

  // Item-label intensity ramp (1 calm → 5 hot), shared by priority and
  // difficulty so a row of labels reads as one visual language. Keyed by level
  // in `@/utils/itemLabels`; don't add a step here without adding it there.
  labelLevel1: '#78909C',
  labelLevel2: '#00897B',
  labelLevel3: '#F9A825',
  labelLevel4: '#EF6C00',
  labelLevel5: '#C62828',

  // Chart series accents.
  chartPrimary: '#1565C0',
  chartSecondary: '#64B5F6',
  chartAccent: '#2196F3',
  chartAccentMuted: '#90CAF9',
  chartNeutral: '#BDBDBD',
  chartPositive: '#4CAF50',
  chartPositiveMuted: '#A5D6A7',
  chartRed: '#E53935',

  // Heatmap ramp, cold to hot.
  heatMin: '#FFFFFF',
  heatLow: '#BBDEFB',
  heatMid: '#42A5F5',
  heatHigh: '#1565C0',

  // Gradient panel headers.
  gradientBlueFrom: '#1565C0',
  gradientBlueTo: '#42A5F5',
  gradientPurpleFrom: '#6A1B9A',
  gradientPurpleTo: '#AB47BC',

  // Rich-text palette for card content (see shared/styles/richContent.scss).
  // Stored in content by name ("blue", "yellow"), never as a hex, so a card
  // written in light mode still reads in dark mode. `ink*` colour text and
  // callout accents; `mark*` are highlighter fills, applied semi-transparent.
  inkBlue: '#1565C0',
  inkGreen: '#2E7D32',
  inkRed: '#C62828',
  inkOrange: '#D84315',
  inkPurple: '#6A1B9A',
  inkTeal: '#00796B',

  markYellow: '#FFE45C',
  markGreen: '#9BE59F',
  markBlue: '#9FD3FF',
  markPink: '#FFA8CC',
  markPurple: '#D9B3F0',
  markOrange: '#FFC48A',
}

// Dark counterparts. Text-bearing tokens lighten, since dark ink is unreadable
// on a dark surface; fills deepen instead so they do not glare. The five
// mastery steps are kept distinguishable from each other by hue and lightness,
// which is why these are hand-picked rather than mechanically inverted.
const dark = {
  ...inkPaper,

  masteryNew: '#90CAF9',
  masteryWeak: '#EF9A9A',
  masteryFair: '#FFB74D',
  masteryGood: '#A5D6A7',
  masteryMastered: '#CE93D8',

  barNew: '#5b666d',
  barWeak: '#b85c5a',
  barFair: '#bd854a',
  barGood: '#5f9463',
  barMastered: '#8a6896',

  scaleNew: '#757575',
  scaleWeak: '#E57373',
  scaleFair: '#FFB74D',
  scaleGood: '#AED581',
  scaleMastered: '#81C784',

  scaleWeakText: '#EF9A9A',
  scaleFairText: '#FFB74D',
  scaleGoodText: '#C5E1A5',
  scaleMasteredText: '#A5D6A7',

  labelLevel1: '#B0BEC5',
  labelLevel2: '#4DB6AC',
  labelLevel3: '#FDD835',
  labelLevel4: '#FFB74D',
  labelLevel5: '#EF9A9A',

  chartPrimary: '#64B5F6',
  chartSecondary: '#1E88E5',
  chartAccent: '#64B5F6',
  chartAccentMuted: '#1E88E5',
  chartNeutral: '#616161',
  chartPositive: '#81C784',
  chartPositiveMuted: '#4C7A4F',
  chartRed: '#EF5350',

  heatMin: '#1E1E1E',
  heatLow: '#1A3A5C',
  heatMid: '#1E88E5',
  heatHigh: '#90CAF9',

  gradientBlueFrom: '#0D47A1',
  gradientBlueTo: '#1976D2',
  gradientPurpleFrom: '#4A148C',
  gradientPurpleTo: '#7B1FA2',

  inkBlue: '#90CAF9',
  inkGreen: '#A5D6A7',
  inkRed: '#EF9A9A',
  inkOrange: '#FFB74D',
  inkPurple: '#CE93D8',
  inkTeal: '#80CBC4',

  markYellow: '#C9A800',
  markGreen: '#2E7D32',
  markBlue: '#1565C0',
  markPink: '#AD1457',
  markPurple: '#6A1B9A',
  markOrange: '#E65100',
}

export const vuetify = createVuetify({
  defaults: {
    // A touch screen has no hover: a tap opens a tooltip that then never sees
    // the pointer leave, so it stays stuck over the page. Touch screens get none.
    VTooltip: { disabled: isTouchScreen },
  },
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: { mdi },
  },
  theme: {
    defaultTheme: initialThemeName(),
    themes: {
      light: {
        dark: false,
        colors: light,
      },
      dark: {
        dark: true,
        colors: {
          background: '#212121',
          surface: '#1E1E1E',
          // A soft blue: calm on dark, and clear of the category colors.
          primary: '#7AA2F7',
          secondary: '#03DAC6',
          error: '#CF6679',
          ...dark,
        },
      },
    },
  },
})
