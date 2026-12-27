import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { SETTINGS_WIDTH } from '../../src/components/SettingsCommon';
import { IconTile, NavIcon, SidebarSectionLabel } from '../../src/components/ui';
import { colors, radius, spacing, type } from '../../src/theme';

/**
 * This screen's job is purely navigation: labelled groups of rows that drill
 * into their own full-screen subpages (see app/settings/*.tsx). The rows are
 * drawn the same way as the More screen's: one bordered card each, an outline
 * icon on a tile, the name and a chevron.
 */

interface SettingsItem {
  key: string;
  icon: keyof typeof Feather.glyphMap | 'whatsapp';
  label: string;
  path: string;
}

const GROUPS: { label: string; items: SettingsItem[] }[] = [
  {
    label: 'Account',
    items: [
      { key: 'account', icon: 'user', label: 'Account', path: '/settings/account' },
      { key: 'billing', icon: 'credit-card', label: 'Plan & billing', path: '/billing' },
    ],
  },
  {
    label: 'Preferences',
    items: [
      { key: 'notifications', icon: 'bell', label: 'Notifications', path: '/settings/notifications' },
      { key: 'voice', icon: 'message-circle', label: 'Voice', path: '/settings/voice' },
      { key: 'microphone', icon: 'mic', label: 'Microphone', path: '/settings/microphone' },
    ],
  },
  {
    label: 'Calls',
    items: [{ key: 'call-cover', icon: 'phone-missed', label: 'Missed & declined calls', path: '/settings/call-cover' }],
  },
  {
    label: 'Connections',
    items: [
      { key: 'calendar', icon: 'calendar', label: 'Google Calendar', path: '/settings/google-calendar' },
      { key: 'wa-agent', icon: 'whatsapp', label: 'Agent on WhatsApp', path: '/settings/whatsapp-agent' },
      { key: 'wa-business', icon: 'shopping-bag', label: 'WhatsApp for customers', path: '/settings/whatsapp-business' },
      { key: 'connection', icon: 'info', label: 'Connection', path: '/settings/connection' },
    ],
  },
];

export default function Settings() {
  const router = useRouter();

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: SETTINGS_WIDTH }]}>
      {GROUPS.map((group) => (
        <View key={group.label}>
          <SidebarSectionLabel>{group.label}</SidebarSectionLabel>
          {group.items.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              onPress={() => router.push(item.path as never)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <IconTile
                icon={
                  item.key === 'billing' ? (
                    <NavIcon glyph="◈" size={17} color={colors.text} />
                  ) : item.icon === 'whatsapp' ? (
                    <NavIcon glyph="✆" size={17} color={colors.text} />
                  ) : (
                    <Feather name={item.icon} size={17} color={colors.text} />
                  )
                }
              />
              <Text style={styles.rowTitle}>{item.label}</Text>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, paddingBottom: spacing.xl, width: '100%', alignSelf: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600', flex: 1 },
  chevron: { ...type.h2, color: colors.textMuted },
});
