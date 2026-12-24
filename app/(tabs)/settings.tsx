import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../../src/auth/AuthContext';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, spacing, type } from '../../src/theme';

/**
 * This screen's job is purely navigation: a grouped list of rows, each a
 * colored icon chip + label + chevron, that drills into its own full-screen
 * settings subpage (see app/settings/*.tsx). It deliberately departs from
 * this app's usual "Control" design system (see theme.ts's header comment —
 * one precise accent, no rainbow icon tiles) because the brief here was to
 * match a phone OS settings screen exactly: grouped white cards on a light
 * page, a distinct tint per row. That's scoped to this one screen's chips —
 * every subpage this links to keeps the app's normal Card/Body/Button look.
 */

const CHIP_BLUE = colors.blue500;
const CHIP_GREEN = colors.success;
const CHIP_ORANGE = '#E8863C';
const CHIP_PURPLE = '#8C63D1';
const CHIP_TEAL = '#2E9E97';
const CHIP_GRAY = '#8891A6';

interface SettingsItem {
  key: string;
  emoji: string;
  bg: string;
  label: string;
  path: string;
}

const GROUPS: SettingsItem[][] = [
  [
    { key: 'account', emoji: '👤', bg: CHIP_BLUE, label: 'Account', path: '/settings/account' },
    { key: 'billing', emoji: '💳', bg: CHIP_ORANGE, label: 'Plan & billing', path: '/billing' },
  ],
  [
    { key: 'notifications', emoji: '🔔', bg: colors.danger, label: 'Notifications', path: '/settings/notifications' },
    { key: 'voice', emoji: '🗣', bg: CHIP_PURPLE, label: 'Voice', path: '/settings/voice' },
    { key: 'microphone', emoji: '🎙', bg: CHIP_TEAL, label: 'Microphone', path: '/settings/microphone' },
  ],
  [
    { key: 'calendar', emoji: '📅', bg: CHIP_GREEN, label: 'Google Calendar', path: '/settings/google-calendar' },
    { key: 'wa-agent', emoji: '📱', bg: CHIP_GREEN, label: 'Agent on WhatsApp', path: '/settings/whatsapp-agent' },
    { key: 'wa-business', emoji: '💼', bg: CHIP_BLUE, label: "WhatsApp for customers", path: '/settings/whatsapp-business' },
  ],
  [{ key: 'connection', emoji: 'ℹ️', bg: CHIP_GRAY, label: 'Connection', path: '/settings/connection' }],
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
      <View style={[styles.chip, { backgroundColor: item.bg }]}>
        <Text style={styles.chipGlyph}>{item.emoji}</Text>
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
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipGlyph: { fontSize: 16, lineHeight: 19 },
  rowLabel: { ...type.body, color: colors.text, flex: 1 },
  signOutRow: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
  },
  signOutText: { ...type.body, color: colors.danger, fontWeight: '600' },
});
