import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch as RNSwitch,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { colors, edge, glow, radius, shadow, spacing, type } from '../theme';

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Card({ children, style, raised }: { children: React.ReactNode; style?: ViewStyle; raised?: boolean }) {
  return <View style={[styles.card, raised && styles.cardRaised, style]}>{children}</View>;
}

export function H1({ children }: { children: React.ReactNode }) {
  return <Text style={styles.h1}>{children}</Text>;
}

export function H2({ children }: { children: React.ReactNode }) {
  return <Text style={styles.h2}>{children}</Text>;
}

/** A section heading with a small accent icon tile — used in place of a bare H2
 *  wherever a card's purpose reads better with a glyph next to it. */
export function IconHeading({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={styles.iconHeading}>
      <View style={styles.iconHeadingTile}>{icon}</View>
      <Text style={styles.h2Inline}>{children}</Text>
    </View>
  );
}

export function Body({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Divider({ style }: { style?: ViewStyle }) {
  return <View style={[styles.divider, style]} />;
}

/** Small round or square icon chip — used for an avatar initial or a glyph button background. */
export function IconTile({
  children,
  tone = 'neutral',
  size = 36,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'accent2';
  size?: number;
}) {
  const toneStyle = tone === 'accent' ? styles.tileAccent : tone === 'accent2' ? styles.tileAccent2 : styles.tileNeutral;
  return (
    <View style={[styles.tile, toneStyle, { width: size, height: size, borderRadius: size * 0.3 }]}>{children}</View>
  );
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput
        {...props}
        placeholderTextColor={colors.textFaint}
        style={[styles.input, props.style]}
      />
    </View>
  );
}

export function Switch({ value, onValueChange }: { value: boolean; onValueChange: (v: boolean) => void }) {
  return (
    <RNSwitch
      value={value}
      onValueChange={onValueChange}
      trackColor={{ false: colors.borderStrong, true: colors.accent }}
      thumbColor={colors.onAccent}
      ios_backgroundColor={colors.borderStrong}
    />
  );
}

export function Button({
  title,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  size = 'default',
  icon,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'link' | 'linkDanger';
  /** 'small' is a compact pill sized to its label, for secondary actions. */
  size?: 'default' | 'small';
  icon?: React.ReactNode;
}) {
  const isDisabled = disabled || loading;
  const isLink = variant === 'link' || variant === 'linkDanger';
  // A link is text only, so it is always compact regardless of size.
  const small = size === 'small' || isLink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed, hovered }: any) => [
        styles.button,
        small && styles.buttonSmall,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'ghost' && styles.buttonGhost,
        variant === 'danger' && styles.buttonDanger,
        isLink && styles.buttonLink,
        (pressed || hovered) && !isDisabled && variant === 'ghost' && styles.buttonGhostHover,
        pressed && !isDisabled && !isLink && variant !== 'ghost' && styles.buttonPressed,
        isDisabled && styles.buttonDisabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={
            variant === 'linkDanger'
              ? colors.dangerText
              : variant === 'primary' || variant === 'danger'
                ? colors.onAccent
                : colors.accent
          }
        />
      ) : (
        <>
          {icon}
          <Text
            style={[
              styles.buttonText,
              small && styles.buttonTextSmall,
              (variant === 'secondary' || variant === 'ghost') && styles.buttonTextDark,
              variant === 'link' && styles.buttonTextLink,
              variant === 'linkDanger' && styles.buttonTextLinkDanger,
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  onPress,
  children,
  active,
  size = 36,
}: {
  onPress: () => void;
  children: React.ReactNode;
  active?: boolean;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed, hovered }: any) => [
        styles.iconButton,
        { width: size, height: size, borderRadius: size * 0.32 },
        active && styles.iconButtonActive,
        (pressed || hovered) && !active && styles.iconButtonHover,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Pill({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent' }) {
  const toneStyle =
    tone === 'good'
      ? styles.pillGood
      : tone === 'warn'
        ? styles.pillWarn
        : tone === 'bad'
          ? styles.pillBad
          : tone === 'accent'
            ? styles.pillAccent
            : styles.pillNeutral;
  const textStyle =
    tone === 'good'
      ? styles.pillTextGood
      : tone === 'warn'
        ? styles.pillTextWarn
        : tone === 'bad'
          ? styles.pillTextBad
          : tone === 'accent'
            ? styles.pillTextAccent
            : styles.pillText;
  return (
    <View style={[styles.pill, toneStyle]}>
      <Text style={textStyle}>{text}</Text>
    </View>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.errorNote}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function Empty({ title, hint, icon }: { title: string; hint?: string; icon?: React.ReactNode }) {
  return (
    <View style={styles.empty}>
      {icon ? <View style={styles.emptyIcon}>{icon}</View> : null}
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.accent} />
      {label ? <Text style={styles.emptyHint}>{label}</Text> : null}
    </View>
  );
}

/** A shimmering placeholder block for premium loading states (cards, rows, avatars). */
export function Skeleton({ width = '100%', height = 14, style }: { width?: number | `${number}%`; height?: number; style?: ViewStyle }) {
  return <View style={[styles.skeleton, { width: width as any, height, borderRadius: height / 2 }, style]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    ...edge,
  },
  cardRaised: { backgroundColor: colors.cardRaised, ...shadow.soft },
  h1: { ...type.h1, color: colors.text, marginBottom: spacing.sm },
  h2: { ...type.h2, color: colors.text, marginBottom: spacing.sm },
  h2Inline: { ...type.h2, color: colors.text },
  iconHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  iconHeadingTile: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { ...type.body, color: colors.text },
  muted: { color: colors.textMuted },
  label: { ...type.label, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
  divider: { height: 1, backgroundColor: colors.borderSoft },
  tile: { alignItems: 'center', justifyContent: 'center' },
  tileNeutral: { backgroundColor: colors.cardRaised, ...edge },
  tileAccent: { backgroundColor: colors.accentSoft },
  tileAccent2: { backgroundColor: colors.accent2Soft },
  field: { marginBottom: spacing.md, gap: spacing.xs },
  input: {
    ...edge,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    ...type.body,
    color: colors.text,
    backgroundColor: colors.cardRaised,
  },
  button: {
    flexDirection: 'row',
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 38,
    minWidth: 88,
    // Actions sit on the right edge of whatever contains them.
    alignSelf: 'flex-end',
  },
  buttonSmall: {
    minHeight: 32,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    minWidth: 72,
  },
  buttonPrimary: { backgroundColor: colors.accent, ...glow },
  buttonSecondary: { backgroundColor: colors.accentSoft },
  buttonGhost: { backgroundColor: 'transparent', ...edge },
  buttonGhostHover: { backgroundColor: colors.cardHover },
  buttonDanger: { backgroundColor: colors.danger },
  buttonLink: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    minHeight: 0,
    paddingVertical: spacing.sm,
    paddingHorizontal: 0,
    // Compact sizing sets alignSelf: 'flex-start'; a link should instead sit
    // wherever its container puts it, so the caller can align it.
    minWidth: 0,
    alignSelf: 'auto',
  },
  buttonPressed: { opacity: 0.88 },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { ...type.h3, color: colors.onAccent },
  buttonTextSmall: { ...type.small, fontWeight: '600' },
  buttonTextLink: { color: colors.accent },
  buttonTextLinkDanger: { color: colors.dangerText },
  buttonTextDark: { color: colors.text },
  iconButton: { alignItems: 'center', justifyContent: 'center' },
  iconButtonActive: { backgroundColor: colors.accentSoft },
  iconButtonHover: { backgroundColor: colors.cardHover },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  pillNeutral: { backgroundColor: colors.cardRaised, ...edge },
  pillAccent: { backgroundColor: colors.accentSoft },
  pillGood: { backgroundColor: colors.successSoft },
  pillWarn: { backgroundColor: colors.warningSoft },
  pillBad: { backgroundColor: colors.dangerSoft },
  pillText: { ...type.label, color: colors.textMuted, textTransform: 'none' },
  pillTextAccent: { ...type.label, color: colors.accent, textTransform: 'none' },
  pillTextGood: { ...type.label, color: colors.successText, textTransform: 'none' },
  pillTextWarn: { ...type.label, color: colors.warningText, textTransform: 'none' },
  pillTextBad: { ...type.label, color: colors.dangerText, textTransform: 'none' },
  errorNote: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: { ...type.small, color: colors.dangerText },
  empty: { paddingVertical: spacing.xxl, alignItems: 'center', gap: spacing.xs },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.cardRaised,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyTitle: { ...type.h3, color: colors.text },
  emptyHint: { ...type.small, color: colors.textMuted, textAlign: 'center' },
  loading: { paddingVertical: spacing.xxl, alignItems: 'center', gap: spacing.sm },
  skeleton: { backgroundColor: colors.cardRaised },
});
