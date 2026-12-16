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
