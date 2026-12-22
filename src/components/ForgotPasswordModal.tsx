import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Dialog } from './ui';
import { Text } from './Text';
import { CardField, MailIcon, PrimaryButton, TextLink } from './AuthCard';
import { colors, spacing } from '../theme';

/**
 * The "Reset password" modal from the reference design — centered card,
 * dimmed backdrop, one email field, Cancel + Send link. Built on the app's
 * existing Dialog primitive (src/components/ui.tsx) rather than a new
 * RNModal, so it gets the same backdrop-press-to-close behaviour as every
 * other dialog in the app.
 */
export function ForgotPasswordModal({
  visible,
  initialEmail,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  initialEmail: string;
  onClose: () => void;
  onSubmit: (email: string) => Promise<void>;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Reset to the sign-in screen's current email each time the modal opens,
  // the same behaviour as the reference (openForgotModal there copies it
  // from the sign-in email field).
  useEffect(() => {
    if (visible) {
      setEmail(initialEmail);
      setError(null);
    }
  }, [visible, initialEmail]);

  async function submit() {
    setError(null);
    const address = email.trim();
    if (!address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Please enter a valid email address.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(address);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog visible={visible} onClose={onClose} title="Reset password">
      <Text style={styles.subtitle}>We&rsquo;ll send a recovery link to your email.</Text>
      <CardField
        label="Email address"
        value={email}
        onChangeText={setEmail}
        error={error}
        icon={<MailIcon />}
        placeholder="name@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
        onSubmitEditing={submit}
        returnKeyType="go"
      />
      <View style={styles.actions}>
        <View style={styles.cancelButton}>
          <TextLink title="Cancel" onPress={onClose} disabled={busy} />
        </View>
        <View style={styles.sendButton}>
          <PrimaryButton title="Send link" onPress={submit} loading={busy} />
        </View>
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  subtitle: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: -4, marginBottom: spacing.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginTop: spacing.xs },
  cancelButton: { paddingVertical: 14 },
  sendButton: { flex: 1 },
});
