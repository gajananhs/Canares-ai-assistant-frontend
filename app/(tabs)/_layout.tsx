import React, { useEffect, useState } from 'react';
import { Redirect, Tabs, useRouter } from 'expo-router';
import { Platform, Pressable, Text, useWindowDimensions, View, type ColorValue } from 'react-native';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from '../../src/components/Logo';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, shadow } from '../../src/theme';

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
        <Text style={{ fontSize: 18, color: colors.text }}>✎</Text>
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
function TabIcon({ glyph, color }: { glyph: string; color: ColorValue }) {
  return <Text style={{ fontSize: 18, color }}>{glyph}</Text>;
}

/**
 * Below this width the bottom bar stays: a side rail would eat too much of a
 * phone's screen, and eight labels will not fit across it either.
 */
const SIDEBAR_MIN_WIDTH = 900;

/** Where the tab pills sit inside the rail, so the logo centres over them. */
const RAIL_ITEM_LEFT = 38;
const RAIL_ITEM_WIDTH = 178;

/**
 * Desktop navigation rail: the wordmark sits on top, the tab list beneath.
 * The rail's background and soft shadow live on this wrapper (the tab bar
 * itself is transparent in this mode) so the logo and the tabs read as one
 * surface.
 */
function SidebarTabBar(props: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    // No width here: the bar sizes itself (the navigator gives the rail its
    // 360dp minimum), and the wrapper simply wraps it so the rail looks
    // exactly as it did before the logo was added.
    <View
      style={{
        backgroundColor: colors.surfaceSunken,
        paddingTop: insets.top + 20,
        ...shadow.soft,
      }}
    >
      <Logo
        style={{
          marginLeft: RAIL_ITEM_LEFT,
          width: RAIL_ITEM_WIDTH,
          paddingBottom: 12,
        }}
      />
      <BottomTabBar {...props} />
    </View>
  );
}

export default function TabsLayout() {
  const { user, initializing } = useAuth();
  const { width } = useWindowDimensions();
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
              width: 208,
            }
          : {
              backgroundColor: colors.surfaceSunken,
              borderTopWidth: 0,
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
          : { flex: 1, borderRadius: 14, marginHorizontal: 3, marginVertical: 5 },
        sceneStyle: { backgroundColor: colors.surfaceAlt },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Assistant',
          tabBarIcon: ({ color }) => <TabIcon glyph="✦" color={color} />,
        }}
      />
      <Tabs.Screen
        name="calls"
        options={{ title: 'Calls', tabBarIcon: ({ color }) => <TabIcon glyph="☎" color={color} /> }}
      />
      <Tabs.Screen
        name="reminders"
        options={{ title: 'Reminders', tabBarIcon: ({ color }) => <TabIcon glyph="◷" color={color} /> }}
      />
      <Tabs.Screen
        name="events"
        options={{ title: 'Events', tabBarIcon: ({ color }) => <TabIcon glyph="▦" color={color} /> }}
      />
      <Tabs.Screen
        name="whatsapp"
        options={{ title: 'WhatsApp', tabBarIcon: ({ color }) => <TabIcon glyph="✆" color={color} /> }}
      />
      <Tabs.Screen
        name="notes"
        options={{
          title: 'Notes',
          tabBarIcon: ({ color }) => <TabIcon glyph="✎" color={color} />,
          // Android app: reachable from the header icon instead of the bar
          // (href: null keeps the route/deep-link working, just hidden from
          // the tab bar). Web keeps it listed as a normal tab.
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
      <Tabs.Screen
        name="documents"
        options={{ title: 'Documents', tabBarIcon: ({ color }) => <TabIcon glyph="▤" color={color} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color }) => <TabIcon glyph="⚙" color={color} />,
          href: Platform.OS !== 'web' ? null : undefined,
        }}
      />
    </Tabs>
  );
}
