/**
 * Canares AI — "Control" design system.
 *
 * Grounded in what this app actually is: an operations assistant for a
 * precision-manufacturing and automation company, not a consumer utility.
 * The reference point is an instrument panel, not a greeting-card app —
 * dark graphite canvas, flat hairline surfaces (no drop shadows, no
 * neumorphic counter-shadows), one precise accent, and square-cornered
 * status tags instead of soft pill badges. Field labels are sentence case
 * with light tracking rather than shouted uppercase, which is the default
 * every generated UI reaches for.
 */
import { Platform, type ViewStyle } from 'react-native';

export const colors = {
  // Canvas and surfaces — cool graphite, not pure black.
  surfaceAlt: '#12151B', // page background
  surface: '#1A1F27', // cards
  surfaceRaised: '#222834', // inputs, chips, pressed states
  surfaceSunken: '#0D0F13', // header, tab bar — darkest layer

  // Hairlines, not shadows, do the separating.
  border: 'rgba(255, 255, 255, 0.09)',
  borderSoft: 'rgba(255, 255, 255, 0.05)',

  // One accent: a precise steel blue, echoing the Canares "Union" mark.
  blue500: '#5C8DF2',
  blue400: '#86AAF5',
  blue100: 'rgba(92, 141, 242, 0.16)',

  text: '#E7EAF1',
  textMuted: '#8991A6',
  textOnDark: '#F3F5FA',
  textOnDarkMuted: '#8991A6',

  success: '#3FD79A',
  successSoft: 'rgba(63, 215, 154, 0.14)',
  successText: '#3FD79A',

  warning: '#E8B454',
  warningSoft: 'rgba(232, 180, 84, 0.14)',
  warningText: '#E8B454',

  danger: '#F2707B',
  dangerSoft: 'rgba(242, 112, 123, 0.14)',
  dangerText: '#F2707B',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Tighter, squarer radii than a soft consumer app — reads as engineered. */
export const radius = {
  sm: 4,
  md: 6,
  lg: 8,
  pill: 999,
} as const;

export const font = {
  heading: 'SpaceGrotesk_600SemiBold',
  headingBold: 'SpaceGrotesk_700Bold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
} as const;

const fontFamily = Platform.select({
  web: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  default: undefined,
});

/** Monospace for IDs, timestamps and other machine-read values — web only. */
const monoFamily = Platform.select({
  web: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  default: undefined,
});

export const type = {
  h1: { fontFamily, fontSize: 20, lineHeight: 26, fontWeight: '700' as const },
  h2: { fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  h3: { fontFamily, fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  body: { fontFamily, fontSize: 13, lineHeight: 19, fontWeight: '400' as const },
  small: { fontFamily, fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
  // Sentence case with light tracking, not shouted uppercase.
  label: { fontFamily, fontSize: 11.5, lineHeight: 15, fontWeight: '500' as const, letterSpacing: 0.2 },
  mono: { fontFamily: monoFamily, fontSize: 11, lineHeight: 15, fontWeight: '500' as const },
} as const;

/** Flat hairline surfaces — the standing look for cards, inputs, ghost buttons. */
export const edge = {
  borderWidth: 1,
  borderColor: colors.border,
} as const;

/** Plain black elevation, for the one surface that still needs to float: the nav rail. */
function raised(offsetY: number, blur: number, native: number): ViewStyle {
  if (Platform.OS === 'web') {
    return { boxShadow: `0px ${offsetY}px ${blur}px rgba(0, 0, 0, 0.45)` } as ViewStyle;
  }
  return {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: offsetY },
    shadowOpacity: 0.45,
    shadowRadius: blur / 2,
    elevation: native,
  };
}

/**
 * The one moment of lift in the whole system: a low, tight accent glow
 * behind the primary action, never used on more than one control per screen.
 */
function glow(): ViewStyle {
  if (Platform.OS === 'web') {
    return { boxShadow: `0px 2px 14px rgba(92, 141, 242, 0.35)` } as ViewStyle;
  }
  return {
    shadowColor: colors.blue500,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 7,
    elevation: 4,
  };
}

export const shadow = {
  tiny: raised(1, 3, 1),
  /** Cards stay flat (hairline only); this is only for the floating nav rail. */
  soft: raised(3, 14, 5),
  lifted: glow(),
} as const;
