import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { useAuth } from '../../src/auth/AuthContext';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, spacing, type } from '../../src/theme';

/**
 * This screen's job is purely navigation: a grouped list of rows, each an
 * icon + label + chevron, that drills into its own full-screen settings
 * subpage (see app/settings/*.tsx). White page, grouped white cards with a
 * hairline border, flat black-on-white icon chips — no per-row color.
 *
 * The row glyphs are real Font Awesome icons (via @expo/vector-icons, which
 * bundles the Font Awesome 5 font so it renders identically on the native
 * app and on web with no external request) rather than this app's usual
 * hand-drawn nav glyphs.
 */

interface SettingsItem {
  key: string;
  icon: string;
  brand?: boolean;
  label: string;
  path: string;
}

const GROUPS: SettingsItem[][] = [
  [
    { key: 'account', icon: 'user-circle', label: 'Account', path: '/settings/account' },
    { key: 'billing', icon: 'credit-card', label: 'Plan & billing', path: '/billing' },
  ],
  [
    { key: 'notifications', icon: 'bell', label: 'Notifications', path: '/settings/notifications' },
    { key: 'voice', icon: 'comment-dots', label: 'Voice', path: '/settings/voice' },
    { key: 'microphone', icon: 'microphone-alt', label: 'Microphone', path: '/settings/microphone' },
  ],
  [{ key: 'call-cover', icon: 'phone-slash', label: 'Missed & declined calls', path: '/settings/call-cover' }],
  [
    { key: 'calendar', icon: 'calendar-alt', label: 'Google Calendar', path: '/settings/google-calendar' },
    { key: 'wa-agent', icon: 'whatsapp', brand: true, label: 'Agent on WhatsApp', path: '/settings/whatsapp-agent' },
    { key: 'wa-business', icon: 'store', label: 'WhatsApp for customers', path: '/settings/whatsapp-business' },
  ],
  [{ key: 'connection', icon: 'info-circle', label: 'Connection', path: '/settings/connection' }],
];

function ChevronRight() {
  return (
    <Svg width={9} height={15} viewBox="0 0 9 15" fill="none">
      <Path
        d="M1.25 1.25L7 7.5L1.25 13.75"
        stroke={colors.textMuted}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function SettingsRow({ item, isLast, onPress }: { item: SettingsItem; isLast: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, !isLast && styles.rowDivider, pressed && styles.rowPressed]}
    >
      <View style={styles.chip}>
        <FontAwesome5 name={item.icon} solid={!item.brand} brand={item.brand} size={16} color={colors.text} />
      </View>
      <Text style={styles.rowLabel}>{item.label}</Text>
      <ChevronRight />
    </Pressable>
  );
}

export default function Settings() {
  const { signOut, busy } = useAuth();
  const router = useRouter();
  const contentWidth = useContentWidth();

  async function handleSignOut() {
    await signOut();
    router.replace('/(auth)/login');
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      {GROUPS.map((group, gi) => (
        <View key={gi} style={styles.group}>
          {group.map((item, i) => (
            <SettingsRow
              key={item.key}
              item={item}
              isLast={i === group.length - 1}
              onPress={() => router.push(item.path as never)}
            />
          ))}
        </View>
      ))}

      <View style={styles.group}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void handleSignOut()}
          disabled={busy}
          style={({ pressed }) => [styles.signOutRow, pressed && styles.rowPressed]}
        >
          <Text style={styles.signOutText}>{busy ? 'Signing out…' : 'Sign out'}</Text>
        </Pressable>
      </View>

      <View style={{ height: spacing.xl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  rowPressed: { backgroundColor: colors.surfaceAlt },
  chip: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: colors.page,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: { ...type.body, color: colors.text, flex: 1 },
  signOutRow: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
  },
  signOutText: { ...type.body, color: colors.danger, fontWeight: '600' },
});
