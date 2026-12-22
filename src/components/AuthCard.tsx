import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInputProps,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { Text, TextInput } from './Text';
import { colors, spacing } from '../theme';

/**
 * The card-and-tab sign-in/sign-up/verify-email look, redrawn in React
 * Native from the reference design (a white rounded card floating on a
 * faint two-tone wash, segmented Sign In/Sign Up tabs, bordered pill
 * fields, a solid brand-blue action button, a toast banner). Used by
 * app/(auth)/login.tsx, register.tsx and verify-email.tsx only — the rest
 * of the signed-out flow (phone sign-in, password reset) still uses the
 * older AuthShell "wavy band" look.
 *
 * This file intentionally reaches past the app's own `colors.blue500` for
 * the literal brand pair (`colors.brandBlue` / `colors.brandAmber`, see
 * theme.ts) so the card matches the actual app icon exactly, the way the
 * reference was drawn to.
 */

/* ----------------------------- Logo mark ------------------------------ */

/** The "C" arc + amber dot mark, redrawn as the exact path/circle used in
 *  the reference and matching assets/icon.png — not the app's older
 *  diamond BrandMark (src/components/Logo.tsx), which this screen does
 *  not use. */
export function AuthLogoMark({ size = 36 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Canares AI logo">
      <Path
        d="M 73.5 27.5 A 33 33 0 1 0 73.5 72.5"
        stroke={colors.brandBlue}
        strokeWidth={15}
        strokeLinecap="butt"
        fill="none"
      />
      <Circle cx={80} cy={50} r={8.2} fill={colors.brandAmber} />
    </Svg>
  );
}

/* ----------------------------- Card shell ------------------------------ */

export function AuthCardScreen({ children }: { children: React.ReactNode }) {
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>
          {/* Two soft, oversized colour washes standing in for the
              reference's radial-gradient background — kept behind the
              card, clipped to the page. */}
          <View pointerEvents="none" style={[styles.wash, styles.washBlue]} />
          <View pointerEvents="none" style={[styles.wash, styles.washAmber]} />
          <View style={styles.card}>{children}</View>
          <Text style={styles.footer}>
            © {new Date().getFullYear()} Canares AI Assistant · Simple, secure, private
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AuthCardHeader({ heading, subheading }: { heading: string; subheading: string }) {
  return (
    <View style={styles.header}>
      <AuthLogoMark size={64} />
      <Text style={styles.heading}>{heading}</Text>
      <Text style={styles.subheading}>{subheading}</Text>
    </View>
  );
}

/* ------------------------------ Seg tabs ------------------------------- */

/** Two plain buttons in a rounded track — the selected one lifted onto a
 *  white, bordered pill; the other sits flat on the track. No sliding
 *  indicator: switching tabs here navigates to a different route (login vs
 *  register), so there is no single mounted element to animate between
 *  the two states. */
export function AuthTabs({ value }: { value: 'signin' | 'signup' }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      <AuthTabButton title="Sign In" selected={value === 'signin'} href="/(auth)/login" />
      <AuthTabButton title="Sign Up" selected={value === 'signup'} href="/(auth)/register" />
    </View>
  );
}

function AuthTabButton({
  title,
  selected,
  href,
}: {
  title: string;
  selected: boolean;
  href: '/(auth)/login' | '/(auth)/register';
}) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={() => {
        if (!selected) router.replace(href);
      }}
      style={[styles.tab, selected && styles.tabSelected]}
    >
      <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{title}</Text>
    </Pressable>
  );
}

/* ------------------------------- Fields -------------------------------- */

/** The small outline envelope glyph in front of the email field. */
export function MailIcon({ color = colors.textMuted, size = 16 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8}>
      <Path strokeLinecap="round" strokeLinejoin="round" d="M3 7.5l9 6 9-6M4 6h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V7a1 1 0 011-1z" />
    </Svg>
  );
}

/** The small outline handset glyph in front of the phone field — same
 *  stroke weight/size as MailIcon so the two fields read as one family. */
export function PhoneFieldIcon({ color = colors.textMuted, size = 16 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8}>
      <Path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.5 4h3l1.5 4-2 1.5a12 12 0 006 6l1.5-2 4 1.5v3a1.5 1.5 0 01-1.6 1.5A16 16 0 013 5.6 1.5 1.5 0 014.5 4z"
      />
    </Svg>
  );
}

export function CardField({
  label,
  error,
  style,
  icon,
  onFocus,
  onBlur,
  ...props
}: { label: string; error?: string | null; icon?: React.ReactNode } & TextInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          {...props}
          placeholderTextColor={colors.textMuted}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.fieldInput,
            !!icon && styles.fieldInputWithIcon,
            focused && styles.fieldInputFocused,
            !!error && styles.fieldInputError,
            style,
          ]}
        />
        {icon ? <View style={styles.leadingIcon}>{icon}</View> : null}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

/** A password field with the show/hide eye toggle from the reference, and
 *  (when `strength` is passed) the three-bar strength meter under it. */
export function PasswordField({
  label,
  value,
  onChangeText,
  error,
  strength,
  ...props
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  error?: string | null;
  /** Pass true on the sign-up password field to show the strength meter. */
  strength?: boolean;
} & Omit<TextInputProps, 'value' | 'onChangeText' | 'secureTextEntry'>) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.passwordRow}>
        <TextInput
          {...props}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={!visible}
          placeholderTextColor={colors.textMuted}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[
            styles.fieldInput,
            styles.passwordInput,
            focused && styles.fieldInputFocused,
            !!error && styles.fieldInputError,
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible((v) => !v)}
          hitSlop={8}
          style={styles.eyeButton}
        >
          <EyeIcon open={visible} />
        </Pressable>
      </View>
      {strength ? <PasswordStrengthMeter value={value} /> : null}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2}>
      <Path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
      />
    </Svg>
  ) : (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2}>
      <Path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      <Path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
      />
    </Svg>
  );
}

/** Weak / Medium / Strong, same three checks as the reference: length,
 *  a mixed-case+digit pair, and either a symbol or real length. */
function scorePassword(value: string): 0 | 1 | 2 | 3 {
  if (!value) return 0;
  let score = 0;
  if (value.length >= 8) score++;
  if (/[A-Z]/.test(value) && /[0-9]/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value) || value.length >= 12) score++;
  return score as 0 | 1 | 2 | 3;
}

function PasswordStrengthMeter({ value }: { value: string }) {
  if (!value) return null;
  const score = scorePassword(value);
  const tone = score <= 1 ? 'weak' : score === 2 ? 'medium' : 'strong';
  const label = tone === 'weak' ? 'Weak password' : tone === 'medium' ? 'Medium strength' : 'Strong password';
  const litColor = tone === 'weak' ? colors.danger : tone === 'medium' ? colors.warning : colors.success;
  const litCount = tone === 'weak' ? 1 : tone === 'medium' ? 2 : 3;
  return (
    <View style={styles.strengthWrap}>
      <View style={styles.strengthBars}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[styles.strengthBar, i < litCount && { backgroundColor: litColor }]} />
        ))}
      </View>
      <Text style={[styles.strengthLabel, { color: litColor }]}>{label}</Text>
    </View>
  );
}

/** A plain checkbox — "Remember me", "I agree to the Terms…" — square with
 *  rounded corners, filled brand-blue when checked. */
export function CardCheckbox({
  checked,
  onToggle,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle} style={styles.checkboxRow} hitSlop={6}>
      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
        {checked ? (
          <Svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke={colors.textOnDark} strokeWidth={3}>
            <Path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </Svg>
        ) : null}
      </View>
      <Text style={styles.checkboxLabel}>{children}</Text>
    </Pressable>
  );
}

/* --------------------------- Buttons & links ---------------------------- */

export function PrimaryButton({ title, onPress, loading }: { title: string; onPress: () => void; loading?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed, loading && styles.primaryButtonDisabled]}
    >
      {loading ? <ActivityIndicator size="small" color={colors.textOnDark} /> : <Text style={styles.primaryButtonText}>{title}</Text>}
    </Pressable>
  );
}

export function TextLink({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} disabled={disabled} hitSlop={8}>
      <Text style={[styles.textLink, disabled && styles.textLinkDisabled]}>{title}</Text>
    </Pressable>
  );
}

export function CardDivider({ label }: { label: string }) {
  return (
    <View style={styles.divider}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerLabel}>{label}</Text>
      <View style={styles.dividerLine} />
    </View>
  );
}

export function GoogleIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <Path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
      <Path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z" />
      <Path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </Svg>
  );
}

export function GitHubIcon({ size = 16, color = colors.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </Svg>
  );
}

export function SocialButton({ label, icon, onPress }: { label: string; icon: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.socialButton, pressed && styles.socialButtonPressed]}
    >
      {icon}
      <Text style={styles.socialButtonText}>{label}</Text>
    </Pressable>
  );
}

/* --------------------------------- Toast --------------------------------- */

type ToastTone = 'success' | 'info' | 'error';
type ToastState = { title: string; message?: string; tone: ToastTone } | null;

/** A floating banner pinned to the top of the screen — "Signed in
 *  successfully", "Google sign-in isn't set up yet" — matching the
 *  reference's toast exactly, auto-dismissing after 4s. One instance lives
 *  in AuthCardScreen's caller (see each screen below) via useAuthToast(). */
export function useAuthToast() {
  const [toast, setToast] = useState<ToastState>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function show(title: string, message?: string, tone: ToastTone = 'success') {
    if (timer.current) clearTimeout(timer.current);
    setToast({ title, message, tone });
    timer.current = setTimeout(() => setToast(null), 4000);
  }

  function hide() {
    if (timer.current) clearTimeout(timer.current);
    setToast(null);
  }

  return { toast, show, hide };
}

export function AuthToast({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  if (!toast) return null;
  const iconBg = toast.tone === 'error' ? colors.dangerSoft : toast.tone === 'info' ? colors.brandBg : colors.successSoft;
  const iconColor = toast.tone === 'error' ? colors.dangerText : toast.tone === 'info' ? colors.brandBlue : colors.successText;
  return (
    <View pointerEvents="box-none" style={styles.toastWrap}>
      <View style={styles.toast}>
        <View style={[styles.toastIcon, { backgroundColor: iconBg }]}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={iconColor} strokeWidth={2.5}>
            {toast.tone === 'error' ? (
              <Path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            ) : (
              <Path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            )}
          </Svg>
        </View>
        <View style={styles.toastText}>
          <Text style={styles.toastTitle}>{toast.title}</Text>
          {toast.message ? <Text style={styles.toastMessage}>{toast.message}</Text> : null}
        </View>
        <Pressable accessibilityLabel="Dismiss notification" onPress={onDismiss} hitSlop={8} style={styles.toastClose}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={2}>
            <Path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </Svg>
        </Pressable>
      </View>
    </View>
  );
}

/* --------------------------------- Styles -------------------------------- */

const CARD_MAX_WIDTH = 440;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.brandBg },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, paddingVertical: spacing.xxl },
  column: { width: '100%', maxWidth: CARD_MAX_WIDTH },
  wash: { position: 'absolute', width: 260, height: 260, borderRadius: 130, opacity: 0.5 },
  washBlue: { top: -60, left: -80, backgroundColor: colors.brandBlue, opacity: 0.05 },
  washAmber: { bottom: -40, right: -70, backgroundColor: colors.brandAmber, opacity: 0.06 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.xl,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0px 20px 50px -15px rgba(26, 54, 168, 0.12), 0px 4px 16px -4px rgba(15, 23, 42, 0.06)' } as object)
      : { shadowColor: colors.brandBlue, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.12, shadowRadius: 24, elevation: 6 }),
  },
  header: { alignItems: 'center', marginBottom: spacing.lg },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: colors.text, textAlign: 'center', marginTop: spacing.sm },
  subheading: { fontSize: 13.5, lineHeight: 19, color: colors.textMuted, marginTop: 2, textAlign: 'center' },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: 4,
    marginBottom: spacing.xl,
    position: 'relative',
  },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 12 },
  tabSelected: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0px 1px 3px rgba(15, 23, 42, 0.08)' } as object)
      : { shadowColor: colors.text, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 }),
  },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  tabTextSelected: { color: colors.brandBlue },
  field: { marginBottom: spacing.lg },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: colors.text, marginBottom: 6 },
  fieldInput: {
    fontSize: 14,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'solid', outlineWidth: 0 } as object) : null),
  },
  fieldInputFocused: { borderColor: colors.brandBlue, backgroundColor: colors.surface },
  fieldInputError: { borderColor: colors.danger },
  fieldInputWithIcon: { paddingLeft: 38 },
  fieldError: { fontSize: 12, fontWeight: '600', color: colors.dangerText, marginTop: 6 },
  inputRow: { position: 'relative', justifyContent: 'center' },
  leadingIcon: { position: 'absolute', left: spacing.md },
  passwordRow: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 42 },
  eyeButton: { position: 'absolute', right: spacing.sm, padding: 6 },
  strengthWrap: { marginTop: spacing.sm },
  strengthBars: { flexDirection: 'row', gap: 6, height: 6 },
  strengthBar: { flex: 1, borderRadius: 3, backgroundColor: colors.border },
  strengthLabel: { fontSize: 11, fontWeight: '600', marginTop: 4, textAlign: 'right' },
  checkboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, flexShrink: 1 },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  checkboxLabel: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, flexShrink: 1 },
  primaryButton: {
    marginTop: spacing.xs,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: colors.brandBlue,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0px 8px 20px -6px rgba(26, 54, 168, 0.45)' } as object)
      : { shadowColor: colors.brandBlue, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 5 }),
  },
  primaryButtonPressed: { backgroundColor: colors.brandBlueHover },
  primaryButtonDisabled: { opacity: 0.85 },
  primaryButtonText: { fontSize: 14, fontWeight: '700', color: colors.textOnDark },
  textLink: { fontSize: 12.5, fontWeight: '600', color: colors.brandBlue },
  textLinkDisabled: { opacity: 0.5 },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: spacing.lg, gap: spacing.sm },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.borderSoft },
  dividerLabel: { fontSize: 11.5, fontWeight: '500', color: colors.textMuted },
  socialButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  socialButtonPressed: { backgroundColor: colors.surfaceAlt },
  socialButtonText: { fontSize: 12.5, fontWeight: '600', color: colors.text },
  footer: { textAlign: 'center', fontSize: 11.5, color: colors.textMuted, marginTop: spacing.lg },
  toastWrap: { position: 'absolute', top: spacing.lg, left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    maxWidth: CARD_MAX_WIDTH,
    width: '92%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0px 10px 30px rgba(15, 23, 42, 0.12)' } as object)
      : { shadowColor: colors.text, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.16, shadowRadius: 14, elevation: 8 }),
  },
  toastIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  toastText: { flex: 1 },
  toastTitle: { fontSize: 13, fontWeight: '700', color: colors.text },
  toastMessage: { fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
  toastClose: { padding: 4 },
});
