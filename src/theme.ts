/**
 * Canares AI — "Control" design system.
 *
 * Grounded in what this app actually is: an operations assistant for a
 * precision-manufacturing and automation company, not a consumer utility.
 * The reference point is an instrument panel, not a greeting-card app —
 * a crisp light canvas, flat hairline surfaces (no drop shadows, no
 * neumorphic counter-shadows), one precise accent, and square-cornered
 * status tags instead of soft pill badges. Field labels are sentence case
 * with light tracking rather than shouted uppercase, which is the default
 * every generated UI reaches for.
 */
import { Platform, type ViewStyle } from 'react-native';

export const colors = {
  // Canvas and surfaces — cool off-white, not stark white-on-white.
  surfaceAlt: '#F3F5F9', // page background
  surface: '#FFFFFF', // cards
  surfaceRaised: '#EEF1F7', // inputs, chips, pressed states, icon tiles
  surfaceSunken: '#FFFFFF', // header, tab bar — same white, separated by a hairline

  // Hairlines, not shadows, do the separating.
  border: '#DEE2EC',
  borderSoft: '#EAEDF4',

  // One accent: a precise steel blue, echoing the Canares "Union" mark.
  blue500: '#3E6FE0',
  blue400: '#6A90EB',
  blue100: '#E2E9FC',

  text: '#1C2333',
  textMuted: '#6C7690',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: '#A7AFC4',

  success: '#1F9A6B',
  successSoft: '#DFF6EC',
  successText: '#157A55',

  warning: '#B5790C',
  warningSoft: '#FBF0D8',
  warningText: '#8F5D04',

  danger: '#D14854',
  dangerSoft: '#FBE2E4',
  dangerText: '#B13642',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/**
 * Width tiers, in logical pixels, formalizing the cutoff the tab layout
 * already used ad hoc (`SIDEBAR_MIN_WIDTH = 900`). `desktop` is kept at
 * exactly that value so the existing bottom-bar/rail switch doesn't move;
 * `tablet` gives two-column layouts a tier of their own below it, and
 * `wide` is for large-desktop-only layout choices (e.g. a resting
 * secondary panel) above it.
 */
export const breakpoints = {
  phone: 0,
  tablet: 600,
  desktop: 900,
  wide: 1200,
} as const;

export type Breakpoint = keyof typeof breakpoints;

/** Highest tier `width` qualifies for, e.g. 820 -> 'tablet'. */
export function breakpointFor(width: number): Breakpoint {
  if (width >= breakpoints.wide) return 'wide';
  if (width >= breakpoints.desktop) return 'desktop';
  if (width >= breakpoints.tablet) return 'tablet';
  return 'phone';
}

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

/** Plain dark elevation, for the one surface that still needs to float: the nav rail. */
function raised(offsetY: number, blur: number, native: number): ViewStyle {
  if (Platform.OS === 'web') {
    return { boxShadow: `0px ${offsetY}px ${blur}px rgba(28, 35, 51, 0.12)` } as ViewStyle;
  }
  return {
    shadowColor: '#1C2333',
    shadowOffset: { width: 0, height: offsetY },
    shadowOpacity: 0.12,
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
    return { boxShadow: `0px 4px 14px rgba(62, 111, 224, 0.28)` } as ViewStyle;
  }
  return {
    shadowColor: colors.blue500,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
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
