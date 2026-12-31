import React, { useEffect, useState } from 'react';
import { Redirect, Tabs, usePathname, useRouter } from 'expo-router';
import { Platform, Pressable, ScrollView, useWindowDimensions, View, type ColorValue } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Text } from '../../src/components/Text';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from '../../src/components/Logo';
import { NavIcon, SidebarSectionLabel } from '../../src/components/ui';
import { useAuth } from '../../src/auth/AuthContext';
import { usePhoneGate } from '../../src/lib/phoneGate';
import { colors, shadow, spacing } from '../../src/theme';

/**
 * The classified navigation groups (Workspace/Communication/Productivity/
 * Knowledge/Account). One list drives both the desktop sidebar (grouped,
 * everything visible — see DesktopSidebarNav) and the Android "More" screen
 * (app/(tabs)/more.tsx, which filters this same list down to the items not
 * already pinned to the bottom bar). `path` is the full
 * route href; `billing` lives outside the (tabs) group so it isn't a Tabs.Screen
 * name like the others.
 */
export const NAV_GROUPS: {
  label: string;
  items: { name: string; title: string; glyph: string; path: string }[];
}[] = [
  { label: 'Workspace', items: [{ name: 'index', title: 'Assistant', glyph: '✦', path: '/(tabs)' }] },
  {
    label: 'Communication',
    items: [
      { name: 'calls', title: 'Calls', glyph: '☎', path: '/(tabs)/calls' },
      { name: 'whatsapp', title: 'WhatsApp', glyph: '✆', path: '/(tabs)/whatsapp' },
      { name: 'circle', title: 'Circle', glyph: '◎', path: '/(tabs)/circle' },
    ],
  },
  {
    label: 'Productivity',
    items: [
      { name: 'reminders', title: 'Reminders', glyph: '◷', path: '/(tabs)/reminders' },
      { name: 'tasks', title: 'Tasks', glyph: '☑', path: '/(tabs)/tasks' },
      { name: 'events', title: 'Events', glyph: '▦', path: '/(tabs)/events' },
      { name: 'notes', title: 'Notes', glyph: '✎', path: '/(tabs)/notes' },
      { name: 'planner', title: 'Planner', glyph: '◰', path: '/(tabs)/planner' },
    ],
  },
  { label: 'Knowledge', items: [{ name: 'documents', title: 'Documents', glyph: '▤', path: '/(tabs)/documents' }] },
  {
    label: 'Account',
    items: [
      { name: 'settings', title: 'Settings', glyph: '⚙', path: '/(tabs)/settings' },
      { name: 'billing', title: 'Billing', glyph: '◈', path: '/billing' },
    ],
  },
];

/** Height of the header's one row, when a screen puts something in it. */
const HEADER_ROW_HEIGHT = 52;

/**
 * The header every tab shares. It has no automatic page title and no shortcut
 * icons: the bottom bar (or the desktop rail) already says which section is
 * open. It carries only what a screen's options hand it — `headerLeft` at the
 * left edge (Settings' title), `headerTitle` centred (the Assistant's Chat /
 * Task history switch, Calls' Logs / Contacts switch) and `headerRight` at
 * the right edge. A screen that sets none gets only the strip that keeps its
 * content clear of the phone's status bar.
 */
function AppHeader({
  options,
}: {
  options: {
    headerLeft?: unknown;
    headerTitle?: unknown;
    headerRight?: unknown;
  };
}) {
  const insets = useSafeAreaInsets();
  const center =
    typeof options.headerTitle === 'function'
      ? (options.headerTitle as (props: { children: string; tintColor?: string }) => React.ReactNode)({
          children: '',
          tintColor: colors.text,
        })
      : null;
  const left =
    typeof options.headerLeft === 'function'
      ? (options.headerLeft as (props: { tintColor?: string }) => React.ReactNode)({ tintColor: colors.text })
      : null;
  const right =
    typeof options.headerRight === 'function'
      ? (options.headerRight as (props: { tintColor?: string }) => React.ReactNode)({ tintColor: colors.text })
      : null;
  return (
    <View style={{ backgroundColor: colors.page, paddingTop: insets.top }}>
      {left || center || right ? (
        <View style={{ height: HEADER_ROW_HEIGHT, alignItems: 'center', justifyContent: 'center' }}>
          {left ? (
            <View style={{ position: 'absolute', left: spacing.lg, top: 0, bottom: 0, justifyContent: 'center' }}>
              {left}
            </View>
          ) : null}
          {center}
          {right ? (
            <View style={{ position: 'absolute', right: spacing.sm, top: 0, bottom: 0, justifyContent: 'center' }}>
              {right}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const ICON_BLACK = '#000000';

/** A bottom-bar or rail icon: the outline when the tab is idle, the filled
 *  form when it is the open one. Which drawing goes with which glyph lives
 *  in NavIcon (src/components/ui.tsx), shared with the More screen. */
function TabIcon({ glyph, color, focused }: { glyph: string; color: ColorValue; focused?: boolean }) {
  // Pure black whether or not the tab is open; the open one is told apart by
  // its filled shape.
  return <NavIcon glyph={glyph} size={25} color={ICON_BLACK} filled={focused} thin />;
}

/**
 * Below this width the bottom bar stays: a side rail would eat too much of a
 * phone's screen, and eight labels will not fit across it either.
 */
const SIDEBAR_MIN_WIDTH = 900;

/** The rail's own width (DesktopSidebarNav's ScrollView, below) — the logo
 *  is given this same width so it centres over the whole rail rather than
 *  just the tab pills, which sit indented inside it. */
const RAIL_WIDTH = 208;

/**
 * The bottom bar's own tabs on native, left to right exactly as they sit in
 * the bar — the five Tabs.Screen entries below that are NOT hidden from the
 * native bar via `href: Platform.OS !== 'web' ? null : undefined` (Tasks,
 * Events, WhatsApp, Circle, Notes and Settings live only behind More). This is the
 * order a left/right swipe moves through (see the swipe gesture in
 * TabsLayout) — not every registered route, just the ones the bar actually
 * shows, so swiping never jumps to a tab with no icon to land on.
 */
const ANDROID_SWIPE_ROUTES = ['/', '/calls', '/reminders', '/documents', '/more'];

/**
 * The desktop rail's own nav list, grouped under NAV_GROUPS's section
 * labels — react-navigation's <BottomTabBar> (used for the bottom bar and,
 * until now, this rail too) renders one flat row per Tabs.Screen with no
 * way to interleave group headers, so the rail builds its list by hand
 * instead: plain Pressable rows navigating with the router, active state
 * read from the current pathname rather than a tab descriptor. This also
 * means the rail is the one place `billing` (outside the (tabs) group, so
 * never a Tabs.Screen) gets a permanent nav entry, next to Settings under
 * Account — desktop has the room every section needs; the Android "More"
 * screen (more.tsx) is where the phone-width equivalent lives.
 */
function DesktopSidebarNav() {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <ScrollView style={{ width: RAIL_WIDTH }} contentContainerStyle={{ paddingBottom: spacing.xl }}>
      {NAV_GROUPS.map((group) => (
        <View key={group.label}>
          <SidebarSectionLabel>{group.label}</SidebarSectionLabel>
          {group.items.map((item) => {
            // usePathname() never includes the '(tabs)' group segment (it
            // returns the actual URL, e.g. '/calls', not the route file's
            // '/(tabs)/calls'), so that prefix is stripped before comparing.
            // '/(tabs)' itself (Assistant/index) needs an exact match —
            // every other route is also a prefix of itself plus nothing
            // else active in this navigator, so startsWith is safe there.
            const itemPath = item.path.replace('/(tabs)', '') || '/';
            const active = itemPath === '/' ? pathname === '/' || pathname === '/(tabs)' : pathname.startsWith(itemPath);
            return (
              <Pressable
                key={item.name}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                onPress={() => router.push(item.path as never)}
                style={({ pressed }) => [
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    height: 40,
                    paddingHorizontal: 16,
                    marginHorizontal: 10,
                    marginVertical: 1,
                    borderRadius: 14,
                    backgroundColor: active ? colors.blue100 : pressed ? colors.surfaceRaised : 'transparent',
                  },
                ]}
              >
                <NavIcon glyph={item.glyph} size={16} color={ICON_BLACK} filled={active} />
                <Text style={{ fontSize: 14, fontWeight: '600', color: active ? colors.text : colors.textMuted }}>
                  {item.title}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

/**
 * Desktop navigation rail: the wordmark sits on top, the grouped tab list
 * beneath. The rail's background and soft shadow live on this wrapper (the
 * nav list itself is transparent) so the logo and the tabs read as one
 * surface.
 */
function SidebarTabBar(_props: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    // No width here: the wrapper sizes itself from DesktopSidebarNav's own
    // fixed width below, and simply wraps it so the rail looks exactly as
    // it did before the logo was added.
    <View
      style={{
        backgroundColor: colors.surfaceSunken,
        paddingTop: insets.top + 20,
        ...shadow.soft,
      }}
    >
      <Logo
        style={{
          width: RAIL_WIDTH,
          paddingBottom: 12,
        }}
      />
      <DesktopSidebarNav />
    </View>
  );
}

export default function TabsLayout() {
  const { user, initializing } = useAuth();
  const phoneGate = usePhoneGate(user);
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  /**
   * The pages are prerendered to static HTML with no window to measure, so
   * the first client render must match that HTML exactly or React throws a
   * hydration mismatch. Start with the bottom bar, as the prerender does,
   * and move to the rail once mounted.
   */
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Recomputed as the window resizes, so dragging a desktop window narrow
  // returns the bar to the bottom rather than leaving a cramped rail.
  const sidebar = mounted && width >= SIDEBAR_MIN_WIDTH;

  if (!initializing && !user) return <Redirect href="/(auth)/login" />;
  // No tab opens for an account that has not confirmed its mobile number —
  // enforced here, on the one layout every tab renders inside, so it holds
  // however the person arrived (sign-in, a cold start, a typed URL on web).
  if (phoneGate === 'required') return <Redirect href="/verify-phone" />;

  /**
   * Native app only (this is the bottom bar's own gesture, and the bar only
   * exists on native — web gets the sidebar, see `sidebar` above): a clear
   * left/right drag anywhere in the screen moves to the adjacent bottom-bar
   * tab, same as tapping its icon — left from Assistant reaches Calls, and
   * so on through ANDROID_SWIPE_ROUTES, stopping at the first/last tab
   * rather than wrapping around.
   *
   * activeOffsetX/failOffsetY are what let this coexist with everything
   * else already handling touches here — a ScrollView's vertical drag, a
   * button's tap, typing in the composer: the pan doesn't engage at all
   * until the finger has moved mostly sideways, so a swipe that starts
   * vertical fails this gesture and falls through to whatever's under it
   * untouched. The distance/velocity check in onEnd is a second filter on
   * top of that, so a short horizontal wobble inside a tap doesn't also
   * fire a tab change.
   */
  const swipeGesture = Gesture.Pan()
    .activeOffsetX([-20, 20])
    .failOffsetY([-15, 15])
    .runOnJS(true)
    .onEnd((e) => {
      const distance = e.translationX;
      const flicked = Math.abs(e.velocityX) > 600;
      if (Math.abs(distance) < 60 && !flicked) return;
      const currentIndex = ANDROID_SWIPE_ROUTES.findIndex((route) =>
        route === '/' ? pathname === '/' || pathname === '/(tabs)' : pathname.startsWith(route)
      );
      if (currentIndex === -1) return;
      const nextIndex = currentIndex + (distance < 0 ? 1 : -1);
      if (nextIndex < 0 || nextIndex >= ANDROID_SWIPE_ROUTES.length) return;
      router.navigate(ANDROID_SWIPE_ROUTES[nextIndex] as never);
    });

  const tabs = (
    <Tabs
      tabBar={sidebar ? (tabBarProps) => <SidebarTabBar {...tabBarProps} /> : undefined}
      screenOptions={{
        // One shared header with no titles in it — see AppHeader above.
        header: ({ options }) => <AppHeader options={options} />,
        // Deep blue on the pale blue pill; well past AA contrast.
        // text on blue100 measures 10.44:1, comfortably past AA (4.5:1).
        // blue500 on blue100 was only 3.09:1 and failed for low-vision users.
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        // Bottom bar: no pill behind the open tab, only its icon changes
        // (filled and darker). The desktop rail keeps its highlight.
        tabBarActiveBackgroundColor: sidebar ? colors.blue100 : 'transparent',
        tabBarPosition: sidebar ? 'left' : 'bottom',
        // The material variant lays the rail out as a navigation rail, where
        // each item spans the rail's width; the default uikit variant sizes
        // each one to its label and ignores tabBarItemStyle here.
        tabBarVariant: sidebar ? 'material' : 'uikit',
        tabBarStyle: sidebar
          ? {
              backgroundColor: 'transparent',
              borderRightWidth: 0,
              borderTopWidth: 0,
              width: RAIL_WIDTH,
            }
          : {
              backgroundColor: colors.surfaceSunken,
              borderTopWidth: 0,
              // Explicit height (library default is 49). The library's own
              // icon wrapper is a fixed 28px tall and its item padding is a
              // fixed 10px (5 top + 5 bottom), both outside our control, so
              // anything less than ~64 here leaves the label almost no room
              // and it gets squashed down to a sliver by flexShrink.
              height: 72 + insets.bottom,
              paddingBottom: insets.bottom,
              ...shadow.soft,
            },
        // Down the side there is room for the label beside the glyph, which
        // reads better than the stacked pair a bottom bar forces.
        /**
         * The rail sizes each tab to its label, and tabBarItemStyle is not
         * applied in this position, so a fixed label width is what makes
         * every tab the same breadth. 92 clears the longest label
         * ("Documents" is about 78px at this size) without wrapping.
         */
        tabBarLabelStyle: sidebar
          ? { fontSize: 14, fontWeight: '600', marginLeft: 10, width: 92 }
          : undefined,
        // The library's own bottom-bar Label forces numberOfLines=1, so a
        // long name like "Reminders" or "Documents" just gets truncated to
        // "Remind…" no matter how small the font goes. A custom renderer
        // (bottom bar only; the sidebar keeps the default Label above,
        // styled by tabBarLabelStyle) lets it wrap to a second line instead,
        // so every tab keeps its full name legible.
        tabBarLabel: sidebar
          ? undefined
          : ({ children }) => (
              <Text
                numberOfLines={2}
                style={{
                  fontSize: 8.5,
                  fontWeight: '700',
                  letterSpacing: -0.2,
                  lineHeight: 10,
                  color: colors.textMuted,
                  textAlign: 'center',
                  marginTop: 2,
                }}
              >
                {children}
              </Text>
            ),
        // Every tab gets the same breadth: the rail fills its width, and in
        // the bottom bar equal flex stops a long label like "Reminders"
        // claiming more room than "Calls".
        tabBarItemStyle: sidebar
          ? {
              flexDirection: 'row',
              justifyContent: 'flex-start',
              paddingHorizontal: 16,
              height: 44,
              // The rail centres its children, so a percentage width is
              // ignored; stretching is what makes every tab equally broad.
              alignSelf: 'stretch',
              borderRadius: 14,
              marginHorizontal: 10,
              marginVertical: 2,
            }
          : { flex: 1, borderRadius: 14, marginHorizontal: 1, marginVertical: 5, justifyContent: 'center' },
        sceneStyle: { backgroundColor: colors.page },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Assistant',
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="✦" color={color} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="calls"
        options={{ title: 'Calls', tabBarIcon: ({ color, focused }) => <TabIcon glyph="☎" color={color} focused={focused} /> }}
      />
      <Tabs.Screen
        name="reminders"
        options={{ title: 'Reminders', tabBarIcon: ({ color, focused }) => <TabIcon glyph="◷" color={color} focused={focused} /> }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: 'Tasks',
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="☑" color={color} focused={focused} />,
          // Android app: reachable from the More tab's Productivity group.
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: 'Events',
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="▦" color={color} focused={focused} />,
          // Android app: reachable from the More tab's Productivity group
          // instead of the bar (href: null keeps the route/deep-link
          // working, just hidden from the tab bar). Web's sidebar lists
          // every section, so it keeps its own normal entry.
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="whatsapp"
        options={{
          title: 'WhatsApp',
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="✆" color={color} focused={focused} />,
          // Android app: reachable from the More tab's Communication group.
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="notes"
        options={{
          title: 'Notes',
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="✎" color={color} focused={focused} />,
          // Android app: reachable from the More tab's Productivity group
          // (href: null keeps the route/deep-link working, just hidden from
          // the tab bar). Web keeps it listed as a normal tab.
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="planner"
        options={{
          title: 'Planner',
          headerLeft: () => (
            <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>
              Planner
            </Text>
          ),
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="◰" color={color} focused={focused} />,
          // Android app: reachable from the More tab's Productivity group.
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="documents"
        options={{ title: 'Documents', tabBarIcon: ({ color, focused }) => <TabIcon glyph="▤" color={color} focused={focused} /> }}
      />
      <Tabs.Screen
        name="circle"
        options={{
          title: 'Circle',
          headerLeft: () => (
            <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>
              Circle
            </Text>
          ),
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="◎" color={color} focused={focused} />,
          // Android app: reachable from the More tab's Communication group.
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          headerLeft: () => (
            <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>
              Settings
            </Text>
          ),
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="⚙" color={color} focused={focused} />,
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          headerLeft: () => (
            <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>
              More
            </Text>
          ),
          tabBarIcon: ({ color }) => <TabIcon glyph="⋯" color={color} />,
          // Android-app-only bottom-bar entry: a grouped directory of
          // everything that doesn't fit the bar (see more.tsx). The
          // desktop sidebar already lists every section directly via
          // DesktopSidebarNav, so a redundant catch-all tab would be noise
          // there — hidden from web entirely, not just from its tab bar.
          href: Platform.OS === 'web' ? null : undefined,
        }}
      />
    </Tabs>
  );

  // Web has no bottom bar to swipe along (see `sidebar` above) — the
  // gesture wrapper is native-only.
  if (Platform.OS === 'web') return tabs;

  return (
    <GestureDetector gesture={swipeGesture}>
      <View style={{ flex: 1 }}>{tabs}</View>
    </GestureDetector>
  );
}
