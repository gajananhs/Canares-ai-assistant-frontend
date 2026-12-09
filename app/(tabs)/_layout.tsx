import React, { useEffect, useState } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { Text, useWindowDimensions, type ColorValue } from 'react-native';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, shadow } from '../../src/theme';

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
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '600', fontSize: 15, color: colors.text },
        // Deep blue on the pale blue pill; well past AA contrast.
        tabBarActiveTintColor: colors.blue500,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarActiveBackgroundColor: colors.blue100,
        tabBarPosition: sidebar ? 'left' : 'bottom',
        // The material variant lays the rail out as a navigation rail, where
        // each item spans the rail's width; the default uikit variant sizes
        // each one to its label and ignores tabBarItemStyle here.
        tabBarVariant: sidebar ? 'material' : 'uikit',
        tabBarStyle: sidebar
          ? {
              backgroundColor: colors.surfaceSunken,
              borderRightWidth: 0,
              borderTopWidth: 0,
              width: 208,
              ...shadow.soft,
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
