/**
 * Canares design system — flat / soft UI.
 *
 * A pale, cool-tinted canvas with surfaces that are the same hue as the
 * page and separated from it by soft, diffuse shadows instead of borders.
 * Generous radii, pastel tone pairs, and a single blue accent.
 */
import { Platform, type ViewStyle } from 'react-native';

export const colors = {
  // Canvas and surfaces.
  surfaceAlt: '#EEF1F7', // page background
  surface: '#F7F9FC', // cards
  surfaceRaised: '#E6EAF3', // inputs, pressed states, chips (slightly inset)
  surfaceSunken: '#EEF1F7', // headers, tab bar (same as canvas: flat)

  // Legacy navy tokens, kept so existing screens stay consistent.
  navy900: '#1F2A44',
  navy800: '#2A3654',
  navy700: '#F7F9FC',
  navy600: '#E6EAF3',

  // Hairlines are intentionally invisible on web, where separation comes
  // from shadow; native keeps a faint version (see `edge` below) since RN
  // has no inset-shadow primitive to carve a surface out of the page.
  border: 'rgba(120, 134, 170, 0.18)',
  borderSoft: 'transparent',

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
  sm: 12,
  md: 16,
  lg: 22,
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
  h1: { fontFamily, fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
  h2: { fontFamily, fontSize: 20, lineHeight: 26, fontWeight: '700' as const },
  h3: { fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body: { fontFamily, fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  small: { fontFamily, fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  label: { fontFamily, fontSize: 12, lineHeight: 16, fontWeight: '600' as const },
} as const;

/**
 * Soft-UI elevation. Each level pairs a dark, low-opacity drop shadow with
 * (on web) a white highlight from the opposite corner, which is what gives
 * the surface its "extruded from the page" look — a CSS boxShadow trick with
 * no React Native equivalent (RN shadows are single-direction and always
 * cast outward, never inset). Native gets the drop shadow plus Android
 * elevation only; see `edge` below for how inputs stay legible there without
 * the inset highlight to carve them out of the page.
 */
const SHADOW_DARK = 'rgba(122, 138, 178, 0.35)';
const SHADOW_LIGHT = 'rgba(255, 255, 255, 0.95)';

function raised(offset: number, blur: number, native: number): ViewStyle {
  if (Platform.OS === 'web') {
    return {
      boxShadow: `${offset}px ${offset}px ${blur}px ${SHADOW_DARK}, -${offset}px -${offset}px ${blur}px ${SHADOW_LIGHT}`,
    } as ViewStyle;
  }
  return {
    shadowColor: '#7A8AB2',
    shadowOffset: { width: offset, height: offset },
    shadowOpacity: 0.35,
    shadowRadius: blur / 2,
    elevation: native,
  };
}

function inset(): ViewStyle {
  if (Platform.OS === 'web') {
    return {
      boxShadow: `inset 2px 2px 5px ${SHADOW_DARK}, inset -2px -2px 5px ${SHADOW_LIGHT}`,
    } as ViewStyle;
  }
  // RN has no inset-shadow primitive, so the "pressed into the page" look
  // can't be reproduced on native — without this, an input would render
  // with no shadow AND no border, indistinguishable from the page behind
  // it. A faint 1px edge keeps inputs visibly separated on Android/iOS.
  return { borderWidth: 1, borderColor: colors.border };
}

export const shadow = {
  /** Cards, list rows, bubbles. */
  soft: raised(5, 14, 3),
  /** Buttons, the active tab, floating controls. */
  lifted: raised(7, 18, 5),
  /** Small chips and pills. */
  tiny: raised(2, 6, 1),
  /** Text inputs and pressed controls: pushed into the page (web); a faint
   * outline on native, see `inset()` above. */
  inset: inset(),
} as const;

/** Legacy export: some screens still import `edge` for a crisp 1px outline. */
export const edge = {
  borderWidth: 1,
  borderColor: colors.border,
} as const;
