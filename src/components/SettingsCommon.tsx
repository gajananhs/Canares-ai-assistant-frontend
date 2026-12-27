import React from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { Text } from './Text';
import { IconTile } from './ui';
import { ChevronLeftIcon } from './SettingsIcons';
import { colors, radius, shadow, spacing, type } from '../theme';

/** A column about as wide as a phone, so desktop shows the same design. */
export const SETTINGS_WIDTH = 460;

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
        // react-native-web colours the thumb of a switched-on control separately.
        {...(Platform.OS === 'web' ? ({ activeThumbColor: colors.surface } as object) : null)}
        ios_backgroundColor={colors.border}
      />
    </View>
  );
}

export function StatusLine({ label, tone, text }: { label: string; tone: 'good' | 'bad' | 'warn'; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
      <Text style={[styles.rowLabel, { minWidth: 140 }]}>{label}</Text>
      <StatusPill text={text} tone={tone} />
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
    paddingVertical: 14,
  },
  rowLabel: { ...type.body, color: colors.textMuted },
  rowValue: { ...type.body, color: colors.text, flexShrink: 1, textAlign: 'right' },
  page: { flex: 1, backgroundColor: colors.surface },
  pageTinted: { backgroundColor: '#F7F8FA' },
  pageContent: { padding: spacing.lg, gap: spacing.lg, width: '100%', maxWidth: SETTINGS_WIDTH, alignSelf: 'center' },
  subtitle: { ...type.body, color: colors.textMuted, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadow.soft,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    maxWidth: '100%',
  },
  statusPillText: { ...type.small, flexShrink: 1 },
  wide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
  },
  wideSolid: { backgroundColor: colors.blue500 },
  wideOutline: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  wideText: { ...type.body, fontWeight: '600' },
  dim: { opacity: 0.6 },
  footer: { borderTopWidth: 1, borderTopColor: colors.borderSoft, padding: spacing.lg },
  footerInner: { width: '100%', maxWidth: SETTINGS_WIDTH, alignSelf: 'center' },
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


/**
 * The frame every settings subpage shares: a titled header with a rule under it,
 * a phone-width column, and an optional footer held at the bottom.
 */
export function SettingsPage({
  title,
  subtitle,
  tinted = false,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  /** A pale page behind white cards. */
  tinted?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  // Keeps the footer's button above the phone's own navigation bar.
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.page, tinted && styles.pageTinted]}>
      <Stack.Screen options={{ title, headerShadowVisible: true, headerTitleStyle: { fontWeight: '600', fontSize: 17 } }} />
      <ScrollView contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled">
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { marginBottom: insets.bottom }]}>
          <View style={styles.footerInner}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

export function SettingsCard({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

const PILL = {
  good: { bg: colors.successSoft, fg: colors.successText, mark: '✓' },
  warn: { bg: colors.warningSoft, fg: colors.warningText, mark: '◆' },
  bad: { bg: colors.dangerSoft, fg: colors.dangerText, mark: '◆' },
  neutral: { bg: colors.surfaceAlt, fg: colors.textMuted, mark: '◆' },
};

/** A rounded status label: tinted by tone, with a tick, diamond or dot before the words. */
export function StatusPill({
  text,
  tone = 'neutral',
  dot = false,
}: {
  text: string;
  tone?: keyof typeof PILL;
  dot?: boolean;
}) {
  const look = PILL[tone];
  return (
    <View style={[styles.statusPill, { backgroundColor: look.bg }]}>
      <Text style={[styles.statusPillText, { color: look.fg }]}>{dot ? '●' : look.mark}</Text>
      <Text style={[styles.statusPillText, { color: look.fg }]}>{text}</Text>
    </View>
  );
}

/** The full-width action at the foot of a card or page. */
export function WideButton({
  title,
  icon,
  onPress,
  loading = false,
  disabled = false,
  outline = false,
}: {
  title: string;
  icon?: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  outline?: boolean;
}) {
  const color = outline ? colors.text : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.wide,
        outline ? styles.wideOutline : styles.wideSolid,
        (pressed || disabled) && styles.dim,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <>
          {icon ? <FontAwesome5 name={icon} solid size={14} color={color} /> : null}
          <Text style={[styles.wideText, { color }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}
