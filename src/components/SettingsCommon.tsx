import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { IconTile, Pill } from './ui';
import { ChevronLeftIcon } from './SettingsIcons';
import { colors, spacing, type } from '../theme';

/**
 * The back button for every pushed screen that shows a header (settings
 * subpages, billing, privacy, …) — wired in once, as the root Stack's own
 * `screenOptions.headerLeft` (see app/_layout.tsx), not per screen.
 *
 * It used to be set per screen instead, each one handing React Navigation
 * its own `headerLeft: () => <SettingsBackButton />`. That is what caused
 * the flash a person could see on every navigation: a screen's own
 * `<Stack.Screen options={...}>` only reaches the navigator after that
 * screen has mounted (it's applied via an effect), so the very first paint
 * used the navigator's own default back arrow, which then swapped out for
 * this one a moment later. Declaring it once, in the Stack's own
 * `screenOptions`, means the navigator has it from its first render —
 * nothing to swap in afterwards. It also fixes the earlier, related bug
 * where a hard refresh (or any direct visit to a subpage's URL) starts the
 * web navigator with no history, and the per-screen version would then
 * never get applied before the navigator fell back to hiding the button
 * outright, since there was no "back" entry for its default to show.
 *
 * `router.replace('/')` is the fallback for that same no-history case,
 * since this button is shared by routes with different natural "homes" —
 * the root route re-routes to wherever a signed-in or signed-out person
 * actually belongs, rather than assuming everything leads back to Settings.
 */
export function SettingsBackButton() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={12}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={styles.backButton}
    >
      <ChevronLeftIcon size={22} color={colors.text} />
    </Pressable>
  );
}

/** A label/value line — used throughout the settings subpages for plain
 *  read-only facts (account details, connection info, status fields). */
export function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

/**
 * Presentational wrapper around the real Switch used by every toggle row
 * across the settings subpages — a gray icon chip, a dark label, and a
 * plain blue iOS-style switch, matching a phone's own Settings app rather
 * than this app's usual accent-tinted controls. value/onValueChange are
 * passed straight through unchanged, so every toggle's actual behaviour
 * (optimistic update, rollback on error, the backend call it fires) lives
 * entirely in the caller. Pass isLast on the final toggle in a group so it
 * skips the divider, the same convention Row's group uses.
 */
export function SettingsToggle({
  icon,
  label,
  value,
  onValueChange,
  isLast = false,
  disabled = false,
}: {
  icon: string | React.ReactNode;
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  isLast?: boolean;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.toggleRow, !isLast && styles.toggleRowDivider]}>
      <View style={styles.toggleRowLeft}>
        <IconTile icon={icon} />
        <Text style={styles.toggleLabel}>{label}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: colors.border, true: colors.blue500 }}
        thumbColor={colors.surface}
        ios_backgroundColor={colors.border}
      />
    </View>
  );
}

export function StatusLine({ label, tone, text }: { label: string; tone: 'good' | 'bad' | 'warn'; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
      <Text style={[styles.rowLabel, { minWidth: 140 }]}>{label}</Text>
      <Pill text={text} tone={tone} />
    </View>
  );
}

const styles = StyleSheet.create({
  backButton: { paddingHorizontal: 4, paddingVertical: 4, marginLeft: -4 },
  row: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowLabel: { ...type.small, color: colors.textMuted },
  rowValue: { ...type.small, color: colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.md,
  },
  toggleRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  toggleRowLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  toggleLabel: { ...type.body, color: colors.text },
});
