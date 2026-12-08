import React, { useEffect, useState } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { Text, useWindowDimensions, type ColorValue } from 'react-native';
import { useAuth } from '../../src/auth/AuthContext';
import { colors } from '../../src/theme';

/** Emoji glyphs keep the scaffold icon-library free. */
function TabIcon({ glyph, color }: { glyph: string; color: ColorValue }) {
  return <Text style={{ fontSize: 18, color }}>{glyph}</Text>;
}

/**
 * Below this width the bottom bar stays: a side rail would eat too much of a
 * phone's screen, and eight labels will not fit across it either.
 */
const SIDEBAR_MIN_WIDTH = 900;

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
      screenOptions={{
        headerStyle: { backgroundColor: colors.surfaceSunken },
        headerShadowVisible: false,
        headerTintColor: colors.textOnDark,
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: colors.blue400,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarPosition: sidebar ? 'left' : 'bottom',
        tabBarStyle: sidebar
          ? {
              backgroundColor: colors.surfaceSunken,
              borderRightColor: colors.borderSoft,
              borderRightWidth: 1,
              borderTopWidth: 0,
              width: 208,
            }
          : {
              backgroundColor: colors.surfaceSunken,
              borderTopColor: colors.borderSoft,
              borderTopWidth: 1,
            },
        // Down the side there is room for the label beside the glyph, which
        // reads better than the stacked pair a bottom bar forces.
        tabBarLabelStyle: sidebar
          ? { fontSize: 14, fontWeight: '600', marginLeft: 10 }
          : undefined,
        tabBarItemStyle: sidebar
          ? { flexDirection: 'row', justifyContent: 'flex-start', paddingHorizontal: 16, height: 48 }
          : undefined,
        sceneStyle: { backgroundColor: colors.surfaceAlt },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Assistant',
          tabBarIcon: ({ color }) => <TabIcon glyph="◆" color={color} />,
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
        options={{ title: 'Notes', tabBarIcon: ({ color }) => <TabIcon glyph="✎" color={color} /> }}
      />
      <Tabs.Screen
        name="documents"
        options={{ title: 'Documents', tabBarIcon: ({ color }) => <TabIcon glyph="▤" color={color} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: ({ color }) => <TabIcon glyph="⚙" color={color} /> }}
      />
    </Tabs>
  );
}
