/**
 * Canares design system — premium AI workspace.
 *
 * Dark-first, inspired by Linear / ChatGPT / Notion / Apple: a deep navy
 * canvas, raised card surfaces one step lighter, a blue→violet accent pair,
 * and a light mode built from the same shape (spacing, radius, type never
 * change between modes — only color does).
 *
 * Mode resolution: the chosen mode is persisted (web: localStorage,
 * native: AsyncStorage) and read back in on load. Reading native storage is
 * async, so a cold native launch always starts dark and a stored "light"
 * choice applies after the lookup resolves on the *next* launch; the web
 * build reads localStorage synchronously, so it is correct immediately.
 * Switching modes at runtime (see `setThemeMode`) reloads the page on web;
 * on native it persists and asks the person to restart. This trade-off beats
 * threading a theme context through every one of this app's ~20 screens,
 * each of which builds its styles once with `StyleSheet.create` at module
 * scope rather than per-render.
 */
import { Platform, type ViewStyle } from 'react-native';

export type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'canaresai.themeMode';

function readStoredMode(): ThemeMode {
  if (Platform.OS === 'web') {
    try {
      const stored = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') return stored;
    } catch {
      /* localStorage unavailable (SSR/prerender) — fall through to default */
    }
  }
  return 'dark';
}

export const themeMode: ThemeMode = readStoredMode();

/** Persists the choice and applies it (reload on web; next launch on native). */
export function setThemeMode(mode: ThemeMode) {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      /* best-effort */
    }
    globalThis.location?.reload();
    return;
  }
  import('./lib/storage')
    .then(({ storage }) => storage.set(THEME_STORAGE_KEY, mode))
    .catch(() => undefined);
}

const dark = {
  bg: '#0B1220',
  bgAlt: '#111C2E',
  card: '#17243A',
  cardRaised: '#1E2E4A',
  cardHover: '#202F4D',
  border: 'rgba(255,255,255,0.08)',
  borderSoft: 'rgba(255,255,255,0.05)',
  borderStrong: 'rgba(255,255,255,0.14)',

  accent: '#477BFF',
  accent2: '#8B5CF6',
  accentSoft: 'rgba(71,123,255,0.16)',
  accent2Soft: 'rgba(139,92,246,0.16)',
  onAccent: '#FFFFFF',

  text: '#F8FAFC',
  textMuted: '#94A3B8',
  textFaint: '#5B6B86',

  success: '#34D399',
  successSoft: 'rgba(52,211,153,0.14)',
  successText: '#6EE7B7',

  warning: '#FBBF24',
  warningSoft: 'rgba(251,191,36,0.14)',
  warningText: '#FCD34D',

  danger: '#F87171',
  dangerSoft: 'rgba(248,113,113,0.14)',
  dangerText: '#FCA5A5',

  scrim: 'rgba(5,9,18,0.72)',
} as const;

const light = {
  bg: '#F3F5FA',
  bgAlt: '#FFFFFF',
  card: '#FFFFFF',
  cardRaised: '#F8FAFC',
  cardHover: '#EEF2FA',
  border: '#E2E7F0',
  borderSoft: '#EBEEF5',
  borderStrong: '#CBD3E3',

  accent: '#3D63D8',
  accent2: '#7C3AED',
  accentSoft: '#E4EAFE',
  accent2Soft: '#EDE4FE',
  onAccent: '#FFFFFF',

  text: '#101828',
  textMuted: '#64748B',
  textFaint: '#94A3B8',

  success: '#059669',
  successSoft: '#D6F5E8',
  successText: '#047857',

  warning: '#B45309',
  warningSoft: '#FCECD3',
  warningText: '#92400E',

  danger: '#DC2626',
  dangerSoft: '#FBE1E1',
  dangerText: '#B91C1C',

  scrim: 'rgba(15,23,42,0.4)',
} as const;

const palette = themeMode === 'light' ? light : dark;

/**
 * Back-compat aliases so the ~20 screens written against the previous
 * "clean enterprise SaaS" token names keep compiling and theming correctly
 * without a per-file rewrite: surfaceAlt/surface/surfaceRaised/surfaceSunken
 * map onto the new bg/card scale, blue500/blue400/blue100 onto the new
 * accent scale, textOnDark(Muted) onto the new onAccent/textMuted.
 */
export const colors = {
  ...palette,

  surfaceAlt: palette.bg,
  surface: palette.card,
  surfaceRaised: palette.cardRaised,
  surfaceSunken: palette.bgAlt,

  blue500: palette.accent,
  blue400: palette.accent2,
  blue100: palette.accentSoft,

  textOnDark: palette.onAccent,
  textOnDarkMuted: themeMode === 'light' ? 'rgba(255,255,255,0.7)' : palette.textMuted,
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

/** The same stack GitHub, Linear and Notion use on the web; native platform defaults elsewhere. */
const fontFamily = Platform.select({
  web: "'Inter var', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  default: undefined,
});

const monoFamily = Platform.select({
  web: "'SF Mono', 'JetBrains Mono', 'Fira Code', ui-monospace, Menlo, Consolas, monospace",
  default: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
});

export const type = {
  display: { fontFamily, fontSize: 30, lineHeight: 37, fontWeight: '700' as const, letterSpacing: -0.4 },
  h1: { fontFamily, fontSize: 20, lineHeight: 27, fontWeight: '700' as const, letterSpacing: -0.2 },
  h2: { fontFamily, fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  h3: { fontFamily, fontSize: 13.5, lineHeight: 18, fontWeight: '600' as const },
  body: { fontFamily, fontSize: 14, lineHeight: 21, fontWeight: '400' as const },
  bodyMedium: { fontFamily, fontSize: 14, lineHeight: 21, fontWeight: '500' as const },
  small: { fontFamily, fontSize: 12.5, lineHeight: 17, fontWeight: '400' as const },
  label: { fontFamily, fontSize: 11, lineHeight: 14, fontWeight: '600' as const },
  mono: { fontFamily: monoFamily, fontSize: 12.5, lineHeight: 19, fontWeight: '400' as const },
} as const;

function raised(offsetY: number, blur: number, native: number, color: string): ViewStyle {
  if (Platform.OS === 'web') {
    return { boxShadow: `0px ${offsetY}px ${blur}px ${color}` } as ViewStyle;
  }
  return {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: offsetY },
    shadowOpacity: themeMode === 'light' ? 0.1 : 0.5,
    shadowRadius: blur / 2,
    elevation: native,
  };
}

const SHADOW_COLOR = themeMode === 'light' ? 'rgba(15,23,42,0.08)' : 'rgba(0,0,0,0.45)';

export const shadow = {
  tiny: raised(1, 3, 1, SHADOW_COLOR),
  soft: raised(2, 10, 3, SHADOW_COLOR),
  lifted: raised(8, 28, 10, SHADOW_COLOR),
} as const;

/** A soft accent-tinted glow behind a primary CTA — web-only; native keeps `shadow.soft`. */
export const glow: ViewStyle =
  Platform.OS === 'web'
    ? ({ boxShadow: `0px 8px 24px ${colors.accentSoft.replace('0.16', '0.35')}` } as ViewStyle)
    : shadow.soft;

/** Content-area surfaces: a crisp 1px outline. */
export const edge = {
  borderWidth: 1,
  borderColor: colors.border,
} as const;

/** The brand's two-tone accent, for a headline word, a progress fill, or a hero panel. */
export const gradient = {
  accent: Platform.select({
    web: `linear-gradient(135deg, ${colors.accent}, ${colors.accent2})`,
    default: colors.accent,
  }) as string,
  accentStyle: (Platform.OS === 'web'
    ? ({ backgroundImage: `linear-gradient(135deg, ${colors.accent}, ${colors.accent2})` } as ViewStyle)
    : ({ backgroundColor: colors.accent } as ViewStyle)) as ViewStyle,
} as const;
