import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInputProps,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Line, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from './Text';
import { colors, spacing } from '../theme';

/**
 * The look shared by every signed-out screen (sign in, sign up, phone sign-in,
 * password reset): a band of soft, overlapping shapes across the top with the
 * screen's two-line headline set on it, then a plain white form beneath —
 * fields that are only a label and an underline, one round arrow button for
 * the action, and quiet underlined links at the foot.
 *
 * The composition follows the reference the screens were redrawn from; the
 * colours are this app's own three blues rather than the reference's plum,
 * pink and mustard, so signing in looks like the app it leads into.
 */

/** The three colours of the top band. Change these three to recolour it. */
const BAND = {
  wash: colors.blue200, // the pale corner, top left
  main: colors.blue500, // the large shape the headline sits on
  accent: colors.text, // the smaller shape down the right side
} as const;

export function AuthShell({
  headline,
  onBack,
  children,
}: {
  /** One or two short lines, e.g. ['Welcome', 'Back']. */
  headline: string[];
  /** Shows a back chevron on the band when given. */
  onBack?: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // About two fifths of the screen, the proportion in the reference, kept
  // within bounds so a short phone still shows the whole form and a tall
  // desktop window does not turn into mostly artwork.
  const bandHeight = Math.max(230, Math.min(340, Math.round(height * 0.38)));

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={styles.column}>
          <View style={[styles.band, { height: bandHeight }]}>
            <Svg
              style={StyleSheet.absoluteFill}
              width="100%"
              height="100%"
              viewBox="0 0 390 330"
              preserveAspectRatio="none"
            >
              <Rect x={0} y={0} width={390} height={330} fill={colors.page} />
              <Path d="M0 0H390V150C300 150 150 190 0 120Z" fill={BAND.wash} />
              <Path
                d="M0 78C60 22 150 62 236 0H390V152C330 122 300 190 262 238C228 280 168 298 108 278C60 262 30 264 0 252Z"
                fill={BAND.main}
              />
              <Path
                d="M390 116C344 106 300 150 282 202C268 242 300 288 346 302C366 308 380 302 390 298Z"
                fill={BAND.accent}
              />
            </Svg>

            {onBack ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                onPress={onBack}
                hitSlop={10}
                style={[styles.back, { top: insets.top + 14 }]}
              >
                <Svg width={22} height={22} viewBox="0 0 22 22">
                  <Path
                    d="M13.5 5L7.5 11L13.5 17"
                    fill="none"
                    stroke={colors.text}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </Pressable>
            ) : (
              <Text style={[styles.wordmark, { top: insets.top + 18 }]}>CANARES</Text>
            )}

            <View style={styles.headline} accessibilityRole="header">
              {headline.map((line) => (
                <Text key={line} style={styles.headlineText}>
                  {line}
                </Text>
              ))}
            </View>
          </View>

          <View style={styles.form}>{children}</View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** A field that is a small label, the typed text, and a line under it — the
 *  line turns blue while the field has the cursor. */
export function LineField({ label, style, onFocus, onBlur, ...props }: { label: string } & TextInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...props}
        placeholderTextColor={colors.border}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[styles.fieldInput, focused && styles.fieldInputFocused, style]}
      />
    </View>
  );
}

/** The screen's one action: its name in bold on the left, a round arrow
 *  button on the right. Either can be pressed. */
export function ArrowAction({ title, onPress, loading }: { title: string; onPress: () => void; loading?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      disabled={loading}
      style={styles.action}
    >
      {({ pressed }) => (
        <>
          <Text style={styles.actionTitle}>{title}</Text>
          <View style={[styles.actionButton, pressed && styles.actionButtonPressed]}>
            {loading ? (
              <ActivityIndicator size="small" color={colors.textOnDark} />
            ) : (
              <Svg width={24} height={24} viewBox="0 0 24 24">
                <Line x1={4} y1={12} x2={19} y2={12} stroke={colors.textOnDark} strokeWidth={1.8} strokeLinecap="round" />
                <Path
                  d="M14 7L19 12L14 17"
                  fill="none"
                  stroke={colors.textOnDark}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            )}
          </View>
        </>
      )}
    </Pressable>
  );
}

/** The underlined links along the bottom: one at each end of the row. */
export function AuthLinks({ children }: { children: React.ReactNode }) {
  return <View style={styles.links}>{children}</View>;
}

export function AuthLink({ title, onPress, busy }: { title: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} disabled={busy} hitSlop={8}>
      <Text style={[styles.link, busy && styles.linkBusy]}>{title}</Text>
    </Pressable>
  );
}

/** A message above the fields: red for something that went wrong, blue for
 *  something that went right (a reset email sent, a password saved). */
export function AuthNote({ message, tone = 'error' }: { message: string | null; tone?: 'error' | 'info' }) {
  if (!message) return null;
  return (
    <View style={[styles.note, tone === 'info' && styles.noteInfo]}>
      <Text style={[styles.noteText, tone === 'info' && styles.noteTextInfo]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  scroll: { flexGrow: 1 },
  // On a wide window the screen is a phone-width column, centred.
  column: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: colors.page },
  band: { width: '100%', overflow: 'hidden' },
  back: { position: 'absolute', left: 20 },
  wordmark: {
    position: 'absolute',
    left: 28,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 3,
    color: colors.text,
  },
  headline: { position: 'absolute', left: 28, bottom: '26%' },
  headlineText: { fontSize: 30, lineHeight: 36, fontWeight: '700', color: colors.textOnDark },
  form: { paddingHorizontal: 28, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  field: { marginBottom: spacing.xl },
  fieldLabel: { fontSize: 13, lineHeight: 16, color: colors.textMuted, marginBottom: 2 },
  fieldInput: {
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
    paddingHorizontal: 0,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.textMuted,
    backgroundColor: 'transparent',
    // The line under the field is the focus indicator; the browser's own
    // outline box would draw a rectangle around a field that has no box.
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'solid', outlineWidth: 0 } as object) : null),
  },
  fieldInputFocused: { borderBottomColor: colors.blue500, borderBottomWidth: 2, paddingBottom: 7 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    marginBottom: spacing.xxl,
  },
  actionTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text },
  actionButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: BAND.main,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0px 8px 18px rgba(62, 111, 224, 0.35)' } as object)
      : { shadowColor: colors.blue500, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 9, elevation: 6 }),
  },
  actionButtonPressed: { backgroundColor: colors.blue400 },
  links: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.lg,
    flexWrap: 'wrap',
    marginBottom: spacing.lg,
  },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.text, textDecorationLine: 'underline' },
  linkBusy: { opacity: 0.5 },
  note: { backgroundColor: colors.dangerSoft, borderRadius: 10, padding: spacing.md, marginBottom: spacing.lg },
  noteInfo: { backgroundColor: colors.blue100 },
  noteText: { fontSize: 13.5, lineHeight: 19, color: colors.dangerText },
  noteTextInfo: { color: colors.text },
});
