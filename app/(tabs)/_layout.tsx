import React, { useEffect, useState } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { Pressable, Text, useWindowDimensions, View, type ColorValue } from 'react-native';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Calendar,
  CheckSquare,
  FileText,
  LayoutDashboard,
  MessageCircle,
  Notebook,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Settings as SettingsIcon,
  Sparkles,
  Timer,
} from 'lucide-react-native';
import { Logo } from '../../src/components/Logo';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, radius, shadow, spacing, type } from '../../src/theme';

const ICONS: Record<string, React.ComponentType<{ color: string; size: number }>> = {
  index: Sparkles,
  dashboard: LayoutDashboard,
  calls: Phone,
  reminders: Timer,
  events: Calendar,
  whatsapp: MessageCircle,
  notes: Notebook,
  documents: FileText,
  settings: SettingsIcon,
};

function TabIcon({ name, color }: { name: string; color: ColorValue }) {
  const Icon = ICONS[name] ?? CheckSquare;
  return <Icon color={color as string} size={19} />;
}

/**
 * Below this width the bottom bar stays: a side rail would eat too much of a
 * phone's screen, and nine labels will not fit across it either.
 */
const SIDEBAR_MIN_WIDTH = 900;

const RAIL_EXPANDED = 216;
const RAIL_COLLAPSED = 76;

/**
 * Desktop navigation rail: the wordmark (or just the mark, collapsed) sits on
 * top, a collapse toggle beneath it, then the tab list, then the signed-in
 * person's name at the foot of the rail.
 */
function SidebarTabBar(props: BottomTabBarProps & { collapsed: boolean; onToggle: () => void }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { collapsed, onToggle, ...tabBarProps } = props;
  return (
    <View
      style={{
        backgroundColor: colors.bgAlt,
        paddingTop: insets.top + 16,
        borderRightWidth: 1,
        borderRightColor: colors.border,
        flex: 1,
        justifyContent: 'space-between',
      }}
    >
      <View>
        <View style={{ paddingHorizontal: collapsed ? 0 : 20, marginBottom: 8 }}>
          {collapsed ? (
            <View style={{ alignItems: 'center' }}>
              <View style={rail.mark}>
                <Text style={rail.markText}>C</Text>
              </View>
            </View>
          ) : (
            <Logo style={{ alignItems: 'flex-start', paddingBottom: 4 }} />
          )}
        </View>
        <BottomTabBar {...(tabBarProps as BottomTabBarProps)} />
      </View>

      <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 14, gap: 10 }}>
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          style={({ hovered }: any) => [rail.collapseBtn, hovered && { backgroundColor: colors.cardHover }]}
        >
          {collapsed ? (
            <PanelLeftOpen color={colors.textMuted} size={17} />
          ) : (
            <>
              <PanelLeftClose color={colors.textMuted} size={17} />
              <Text style={rail.collapseText}>Collapse</Text>
            </>
          )}
        </Pressable>
        {!collapsed && user ? (
          <View style={rail.profile}>
            <View style={rail.avatar}>
              <Text style={rail.avatarText}>{(user.name || user.email || '?').slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={rail.profileName} numberOfLines={1}>
                {user.name || 'Account'}
              </Text>
              <Text style={rail.profileEmail} numberOfLines={1}>
                {user.email}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { user, initializing } = useAuth();
  const { width } = useWindowDimensions();
  const [collapsed, setCollapsed] = useState(false);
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
  const railWidth = collapsed ? RAIL_COLLAPSED : RAIL_EXPANDED;

  if (!initializing && !user) return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      tabBar={
        sidebar
          ? (tabBarProps) => <SidebarTabBar {...tabBarProps} collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
          : undefined
      }
      screenOptions={{
        headerStyle: { backgroundColor: colors.bgAlt },
        headerShadowVisible: false,
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '600', fontSize: 15, color: colors.text },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarActiveBackgroundColor: colors.accentSoft,
        tabBarPosition: sidebar ? 'left' : 'bottom',
        tabBarVariant: sidebar ? 'material' : 'uikit',
        tabBarStyle: sidebar
          ? {
              backgroundColor: 'transparent',
              borderRightWidth: 0,
              borderTopWidth: 0,
              width: railWidth,
            }
          : {
              backgroundColor: colors.bgAlt,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              ...shadow.soft,
            },
        tabBarLabelStyle: sidebar
          ? collapsed
            ? { width: 0, height: 0, opacity: 0 }
            : { fontSize: 13.5, fontWeight: '600', marginLeft: 12, width: 130 }
          : undefined,
        tabBarItemStyle: sidebar
          ? {
              flexDirection: 'row',
              justifyContent: collapsed ? 'center' : 'flex-start',
              paddingHorizontal: collapsed ? 0 : 14,
              height: 44,
              alignSelf: 'stretch',
              borderRadius: radius.md,
              marginHorizontal: collapsed ? 14 : 10,
              marginVertical: 2,
            }
          : { flex: 1, borderRadius: radius.md, marginHorizontal: 3, marginVertical: 5 },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Assistant', tabBarIcon: ({ color }) => <TabIcon name="index" color={color} /> }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{ title: 'Dashboard', tabBarIcon: ({ color }) => <TabIcon name="dashboard" color={color} /> }}
      />
      <Tabs.Screen
        name="calls"
        options={{ title: 'Calls', tabBarIcon: ({ color }) => <TabIcon name="calls" color={color} /> }}
      />
      <Tabs.Screen
        name="reminders"
        options={{ title: 'Reminders', tabBarIcon: ({ color }) => <TabIcon name="reminders" color={color} /> }}
      />
      <Tabs.Screen
        name="events"
        options={{ title: 'Events', tabBarIcon: ({ color }) => <TabIcon name="events" color={color} /> }}
      />
      <Tabs.Screen
        name="whatsapp"
        options={{ title: 'WhatsApp', tabBarIcon: ({ color }) => <TabIcon name="whatsapp" color={color} /> }}
      />
      <Tabs.Screen
        name="notes"
        options={{ title: 'Notes', tabBarIcon: ({ color }) => <TabIcon name="notes" color={color} /> }}
      />
      <Tabs.Screen
        name="documents"
        options={{ title: 'Documents', tabBarIcon: ({ color }) => <TabIcon name="documents" color={color} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: ({ color }) => <TabIcon name="settings" color={color} /> }}
      />
    </Tabs>
  );
}

const rail = {
  mark: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  markText: { ...type.h2, color: colors.onAccent, fontWeight: '700' as const },
  collapseBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: radius.md,
  },
  collapseText: { ...type.small, color: colors.textMuted, fontWeight: '600' as const },
  profile: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  avatarText: { ...type.small, color: colors.accent, fontWeight: '700' as const },
  profileName: { ...type.small, color: colors.text, fontWeight: '600' as const },
  profileEmail: { ...type.label, color: colors.textFaint, textTransform: 'none' as const },
};
