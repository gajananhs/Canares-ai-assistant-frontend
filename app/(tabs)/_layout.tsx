import React, { useEffect, useState } from 'react';
import { Redirect, Tabs, usePathname, useRouter } from 'expo-router';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View, type ColorValue } from 'react-native';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from '../../src/components/Logo';
import {
  AssistantIcon,
  BillingIcon,
  DocumentsIcon,
  EventsIcon,
  GearIcon,
  NotesIcon,
  PhoneIcon,
  RemindersIcon,
  SidebarSectionLabel,
  TasksIcon,
  WhatsAppIcon,
} from '../../src/components/ui';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, shadow, spacing } from '../../src/theme';

/**
 * The classified navigation groups (Workspace/Communication/Productivity/
 * Knowledge/Account). One list drives both the desktop sidebar (grouped,
 * everything visible — see DesktopSidebarNav) and the Android "More" screen
 * (app/(tabs)/more.tsx, which filters this same list down to the items not
 * already pinned to the bottom bar or the header icons). `path` is the full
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
    ],
  },
  {
    label: 'Productivity',
    items: [
      { name: 'reminders', title: 'Reminders', glyph: '◷', path: '/(tabs)/reminders' },
      { name: 'tasks', title: 'Tasks', glyph: '☑', path: '/(tabs)/tasks' },
      { name: 'events', title: 'Events', glyph: '▦', path: '/(tabs)/events' },
      { name: 'notes', title: 'Notes', glyph: '✎', path: '/(tabs)/notes' },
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

/**
 * Android-app-only: Notes and Settings move up here as header icons (see
 * `href: null` on their Tabs.Screen below) so the bottom bar isn't crowded.
 * Gated to native so the web app — where the tab bar/sidebar has plenty of
 * room and desktop users expect every section listed — is untouched.
 */
function HeaderCorner() {
  const router = useRouter();
  return (
    <View style={{ flexDirection: 'row', gap: 4, marginRight: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Notes"
        onPress={() => router.push('/(tabs)/notes')}
        style={({ pressed }) => [
          { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
          pressed && { backgroundColor: colors.surfaceRaised },
        ]}
      >
        <NotesIcon size={18} color={colors.text} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Settings"
        onPress={() => router.push('/(tabs)/settings')}
        style={({ pressed }) => [
          { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
          pressed && { backgroundColor: colors.surfaceRaised },
        ]}
      >
        <Text style={{ fontSize: 18, color: colors.text }}>⚙</Text>
      </Pressable>
    </View>
  );
}

/** Emoji glyphs keep the scaffold icon-library free. */
function TabIcon({ glyph, color, focused }: { glyph: string; color: ColorValue; focused?: boolean }) {
  // The phone, WhatsApp, reminders, tasks, notes, events, documents and
  // settings glyphs get drawn icons instead of the ☎/✆/◷/☑/✎/▦/▤/⚙
  // characters, which render as a full-colour cartoon (Android) or an
  // unclear/generic tiny mark in most system fonts at these sizes — see
  // PhoneIcon's, WhatsAppIcon's, RemindersIcon's, TasksIcon's, NotesIcon's,
  // EventsIcon's, DocumentsIcon's and GearIcon's own comments.
  // Each is Font Awesome's real matched regular (outline)/solid (filled)
  // icon pair, swapped by `focused` — a true outline design, not a stroked
  // hack — except Phone, WhatsApp and Settings, whose Free-tier "regular"
  // style isn't available (see their own comments for the fallback used).
  if (glyph === '☎') return <PhoneIcon size={21} color={color as string} filled={focused} />;
  if (glyph === '✆') return <WhatsAppIcon size={21} color={color as string} filled={focused} />;
  if (glyph === '◷') return <RemindersIcon size={21} color={color as string} filled={focused} />;
  if (glyph === '☑') return <TasksIcon size={21} color={color as string} filled={focused} />;
  if (glyph === '✎') return <NotesIcon size={21} color={color as string} filled={focused} />;
  if (glyph === '▦') return <EventsIcon size={21} color={color as string} filled={focused} />;
  if (glyph === '▤') return <DocumentsIcon size={21} color={color as string} filled={focused} />;
  if (glyph === '⚙') return <GearIcon size={21} color={color as string} filled={focused} />;
  if (glyph === '✦') return <AssistantIcon size={21} color={color as string} filled={focused} />;
  return <Text style={{ fontSize: 20, fontWeight: '600', color }}>{glyph}</Text>;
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
                {item.glyph === '☎' ? (
                  <PhoneIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : item.glyph === '✆' ? (
                  <WhatsAppIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : item.glyph === '◷' ? (
                  <RemindersIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : item.glyph === '✎' ? (
                  <NotesIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : item.glyph === '▦' ? (
                  <EventsIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : item.glyph === '▤' ? (
                  <DocumentsIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : item.glyph === '⚙' ? (
                  <GearIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : item.glyph === '◈' ? (
                  <BillingIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : item.glyph === '✦' ? (
                  <AssistantIcon size={16} color={active ? colors.text : colors.textMuted} filled={active} />
                ) : (
                  <Text style={{ fontSize: 16, color: active ? colors.text : colors.textMuted }}>{item.glyph}</Text>
                )}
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

  return (
    <Tabs
      tabBar={sidebar ? (tabBarProps) => <SidebarTabBar {...tabBarProps} /> : undefined}
      screenOptions={{
        headerStyle: { backgroundColor: colors.surfaceSunken },
        headerShadowVisible: false,
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '600', fontSize: 15, color: colors.text },
        // Android-app-only header icons (see HeaderCorner above); the web
        // app keeps its default header with no right-side icons.
        headerRight: Platform.OS !== 'web' ? () => <HeaderCorner /> : undefined,
        // Deep blue on the pale blue pill; well past AA contrast.
        // text on blue100 measures 10.44:1, comfortably past AA (4.5:1).
        // blue500 on blue100 was only 3.09:1 and failed for low-vision users.
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarActiveBackgroundColor: colors.blue100,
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
          : ({ color, children }) => (
              <Text
                numberOfLines={2}
                style={{
                  fontSize: 8.5,
                  fontWeight: '700',
                  letterSpacing: -0.2,
                  lineHeight: 10,
                  color,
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
        sceneStyle: { backgroundColor: colors.surfaceAlt },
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
          // Android app: reachable from the header icon instead of the bar
          // (href: null keeps the route/deep-link working, just hidden from
          // the tab bar). Web keeps it listed as a normal tab.
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="documents"
        options={{ title: 'Documents', tabBarIcon: ({ color, focused }) => <TabIcon glyph="▤" color={color} focused={focused} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color, focused }) => <TabIcon glyph="⚙" color={color} focused={focused} />,
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color }) => <TabIcon glyph="▸" color={color} />,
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
}
