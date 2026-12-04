/**
 * Canares design system — navy/blue, Space Grotesk headings, Inter body.
 * Single source of truth for colour, spacing and type across the app.
 */
export const colors = {
  navy900: '#071325',
  navy800: '#0B1B33',
  navy700: '#122744',
  navy600: '#1B3660',
  border: '#1F3557',
  borderSoft: '#E3E9F2',

  blue500: '#2F6FED',
  blue400: '#4C8BFF',
  blue100: '#E8F0FF',

  surface: '#FFFFFF',
  surfaceAlt: '#F6F8FC',

  text: '#0B1B33',
  textMuted: '#5A6B85',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: '#A8BBD6',

  success: '#1F9D6B',
  warning: '#D08700',
  danger: '#D3453F',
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

/**
 * Fonts are optional: if the Google Fonts packages are not installed the app
 * falls back to the platform default rather than crashing. Screens therefore
 * reference `type.*` instead of raw family names.
 */
export const type = {
  h1: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
  h2: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const },
  h3: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600' as const },
} as const;
