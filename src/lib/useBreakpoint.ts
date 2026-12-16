import { useEffect, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { breakpointFor, type Breakpoint } from '../theme';

/**
 * Current width tier (see `breakpoints` in theme.ts), recomputed as the
 * window resizes — for a desktop browser window being dragged narrower, or
 * (in principle) a foldable/tablet rotating.
 *
 * Mirrors the mount-guard `app/(tabs)/_layout.tsx` already uses for its own
 * sidebar/bottom-bar switch: web pages are prerendered to static HTML with
 * no window to measure, so the first client render must match that HTML
 * (always 'phone') or React throws a hydration mismatch. Callers that only
 * need "is this phone-sized" can ignore the tier value and just compare
 * against 'phone'; the one-render delay before the real tier lands is the
 * same tradeoff the tab layout already accepts.
 */
export function useBreakpoint(): Breakpoint {
  const { width } = useWindowDimensions();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted ? breakpointFor(width) : 'phone';
}

const CONTENT_WIDTH: Record<Breakpoint, number> = {
  phone: 720,
  tablet: 720,
  desktop: 840,
  wide: 960,
};

/**
 * The centered reading-column width every screen's `content`/`threadInner`
 * style already uses (`maxWidth: 720, alignSelf: 'center'`) — was a fixed
 * 720 everywhere, which reads fine on phone and tablet but leaves a lot of
 * a real desktop browser window unused next to the grouped sidebar. Widens
 * gradually at the desktop/wide tiers instead of jumping straight to
 * edge-to-edge, so long lines of body text don't get harder to read on a
 * big monitor. Callers spread this into their existing content style
 * object (`{ ...styles.content, maxWidth: useContentWidth() }`) rather
 * than replacing it, so padding/alignSelf stay defined in one place.
 */
export function useContentWidth(): number {
  return CONTENT_WIDTH[useBreakpoint()];
}
