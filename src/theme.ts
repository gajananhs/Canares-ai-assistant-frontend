/**
 * Canares design system — clean enterprise SaaS.
 *
 * A pale, cool-tinted canvas with crisp white surfaces, separated by thin
 * 1px borders rather than decoration. Elevation is a single restrained
 * shadow used sparingly (the nav rail, nothing else) — never the paired
 * dark/light counter-shadow of soft-UI/neumorphism, which reads as a dated
 * design trend rather than considered enterprise software.
 */
import { Platform, type ViewStyle } from 'react-native';

export const colors = {
  // Canvas and surfaces.
  surfaceAlt: '#EEF1F7', // page background
  surface: '#FFFFFF', // cards (content area is crisp white)
  surfaceRaised: '#F4F6FA', // inputs, pressed states, chips
  surfaceSunken: '#EEF1F7', // headers, tab bar (same as canvas: flat)

  // Content area uses 1px hairlines; the navigation rail keeps a single soft shadow.
  border: '#D5DBE8',
  borderSoft: '#E2E7F0',

  blue500: '#4F7BF0',
  blue400: '#6C93F5',
  /** Soft accent fill for chips and the user's own chat bubble. */
  blue100: '#DCE6FD',

  text: '#27304A',
  textMuted: '#7A84A0',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: '#7A84A0',

  success: '#3CBF8A',
  successSoft: '#D9F4E8',
  successText: '#1F8A5E',

  warning: '#E0A63A',
  warningSoft: '#FBEFD3',
  warningText: '#9A6B0E',

  danger: '#E5707A',
  dangerSoft: '#FBE0E3',
  dangerText: '#B83C48',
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
  sm: 6,
  md: 8,
  lg: 10,
  // Fully rounded regardless of the chip's height — was 4 (barely rounded, so every
  // status badge rendered as a slightly-softened rectangle instead of an actual pill).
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
 * Platform UI font: the same stack GitHub, Linear and Notion use on the web.
 * On iOS and Android, leaving fontFamily unset gives San Francisco / Roboto.
 */
const fontFamily = Platform.select({
  web: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  default: undefined,
});

export const type = {
  h1: { fontFamily, fontSize: 18, lineHeight: 24, fontWeight: '600' as const },
  h2: { fontFamily, fontSize: 15, lineHeight: 20, fontWeight: '600' as const },
  h3: { fontFamily, fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  body: { fontFamily, fontSize: 13, lineHeight: 19, fontWeight: '400' as const },
  small: { fontFamily, fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
  label: { fontFamily, fontSize: 11, lineHeight: 14, fontWeight: '600' as const },
} as const;

/**
 * A single, restrained drop shadow — one direction, one soft edge, no
 * counter-highlight. This is the Stripe/Linear elevation model: a surface
 * reads as "above" the page from one subtle shadow, not from being carved
 * out of it. Native has one shadow per view, so it gets the drop shadow
 * plus Android elevation.
 */
const SHADOW_COLOR = 'rgba(31, 42, 68, 0.12)';

function raised(offsetY: number, blur: number, native: number): ViewStyle {
  if (Platform.OS === 'web') {
    return {
      boxShadow: `0px ${offsetY}px ${blur}px ${SHADOW_COLOR}`,
    } as ViewStyle;
  }
  return {
    shadowColor: '#1F2A44',
    shadowOffset: { width: 0, height: offsetY },
    shadowOpacity: 0.12,
    shadowRadius: blur / 2,
    elevation: native,
  };
}

export const shadow = {
  /** Small chips and pills. */
  tiny: raised(1, 3, 1),
  /** Cards, list rows, bubbles, the nav rail. */
  soft: raised(2, 8, 3),
  /** Buttons, the active tab, floating controls, modals. */
  lifted: raised(4, 16, 6),
} as const;

/** Content-area surfaces: a crisp 1px outline, no shadow. */
export const edge = {
  borderWidth: 1,
  borderColor: colors.border,
} as const;
