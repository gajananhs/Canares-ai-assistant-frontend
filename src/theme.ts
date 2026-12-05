/**
 * Canares design system — dark.
 *
 * Near-black canvas, slightly lifted cards, hairline borders, and a single
 * blue accent. Tone pairs (soft background + readable foreground) exist for
 * success / warning / danger so no screen needs a literal colour.
 */
export const colors = {
  // Canvas and surfaces, darkest to lightest.
  surfaceAlt: '#0E1013', // page background
  surface: '#191C21', // cards
  surfaceRaised: '#22262D', // inputs, pressed states, chips
  surfaceSunken: '#0A0C0F', // headers, tab bar

  // Legacy navy tokens, kept so existing screens stay consistent.
  navy900: '#07090B',
  navy800: '#0A0C0F',
  navy700: '#191C21',
  navy600: '#22262D',

  border: '#2B313A',
  borderSoft: '#272C34',

  blue500: '#4C8BFF',
  blue400: '#6FA3FF',
  /** Soft accent fill for chips and the user's own chat bubble. */
  blue100: '#1B2740',

  text: '#E9ECF1',
  textMuted: '#98A2B3',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: '#98A2B3',

  success: '#3DD68C',
  successSoft: '#13301F',
  successText: '#7BE3AE',

  warning: '#E9B949',
  warningSoft: '#33280D',
  warningText: '#F0C96B',

  danger: '#F26B6B',
  dangerSoft: '#3A1A1C',
  dangerText: '#FF9B9B',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const font = {
  heading: 'SpaceGrotesk_600SemiBold',
  headingBold: 'SpaceGrotesk_700Bold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
} as const;

export const type = {
  h1: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
  h2: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const },
  h3: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600' as const },
} as const;
