import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { Text, TextInput } from '../../src/components/Text';
import { ApiError } from '../../src/api/client';
import { whatsappLink } from '../../src/api/endpoints';
import { Body, ErrorNote, Loading } from '../../src/components/ui';
import { useApi } from '../../src/lib/useApi';
import { SettingsCard, SettingsPage, SettingsToggle, StatusPill, WideButton } from '../../src/components/SettingsCommon';
import { colors, radius, spacing, type } from '../../src/theme';

/**
 * Links this account to one WhatsApp number as an agent channel — separate
 * from the shared customer-support WhatsApp inbox (that's its own tab).
 * Verification itself only ever happens by replying to a code over
 * WhatsApp, so this screen can only request a code and show status, never
 * complete the link itself — see backend AGENT.md, "WhatsApp as an agent
 * channel".
 */
export default function WhatsappAgentSettings() {
  const data = useApi(() => whatsappLink.get(), []);
  const link = data.data;

  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleRequest() {
    setError(null);
    setBusy(true);
    try {
      const result = await whatsappLink.request(phone.trim());
      setSentTo(result.pendingPhone);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send a code. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlink() {
    setError(null);
    setBusy(true);
    try {
      data.setData(await whatsappLink.unlink());
      setSentTo(null);
      setPhone('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not unlink this number.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(key: 'notifyOnRunCompleted' | 'notifyOnApprovalRequired', value: boolean) {
    setError(null);
    try {
      data.setData(await whatsappLink.updateNotifications({ [key]: value }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update that preference.');
    }
  }

  const isVerified = Boolean(link?.phone);

  if (data.loading) return <Loading />;

  return (
    <SettingsPage title="Agent on WhatsApp" tinted subtitle="Canares AI assistant linked directly to your WhatsApp">
      <ErrorNote message={data.error} />
      <SettingsCard>
        <StatusPill
          dot={isVerified}
          text={isVerified ? 'Connected' : link?.status === 'pending' ? 'Code sent — reply on WhatsApp' : 'Not connected'}
          tone={isVerified ? 'good' : link?.status === 'pending' ? 'warn' : 'neutral'}
        />
        {isVerified && link?.phone ? (
          <View style={styles.number}>
            <Text style={styles.rowLabel}>Number</Text>
            <Text style={styles.numberValue}>{`+${link.phone}`}</Text>
          </View>
        ) : sentTo ? (
          <Body muted>
            We sent a 6-digit code to +{sentTo} on WhatsApp. Reply with that code, from that number, to finish
            connecting — this screen will update once it&apos;s confirmed.
          </Body>
        ) : (
          <>
            <Text style={styles.rowLabel}>WhatsApp number (with country code)</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="e.g. 919448066046"
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              style={styles.input}
            />
          </>
        )}
        {isVerified ? null : (
          <WideButton
            icon="link"
            title={sentTo ? 'Resend code' : 'Send verification code'}
            onPress={() => void handleRequest()}
            loading={busy}
            disabled={!sentTo && phone.trim().length < 8}
          />
        )}
      </SettingsCard>

      {isVerified && link ? (
        <>
          <SettingsCard>
            <SettingsToggle
              icon={<FontAwesome5 name="check-circle" size={18} color={colors.text} />}
              label="Notify when done"
              value={link.notifyOnRunCompleted}
              onValueChange={(v) => handleToggle('notifyOnRunCompleted', v)}
            />
            <SettingsToggle
              icon={<FontAwesome5 name="shield-alt" size={18} color={colors.text} />}
              label="Ask before acting"
              value={link.notifyOnApprovalRequired}
              onValueChange={(v) => handleToggle('notifyOnApprovalRequired', v)}
              isLast
            />
          </SettingsCard>
          <Pressable accessibilityRole="button" onPress={() => void handleUnlink()} disabled={busy} style={styles.unlink}>
            <FontAwesome5 name="unlink" solid size={14} color={colors.danger} />
            <Text style={styles.unlinkText}>{busy ? 'Unlinking…' : 'Unlink number'}</Text>
          </Pressable>
        </>
      ) : null}
      <ErrorNote message={error} />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  rowLabel: { ...type.body, color: colors.textMuted },
  number: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg, paddingTop: spacing.sm },
  numberValue: { ...type.body, color: colors.text, fontWeight: '600' },
  unlink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  unlinkText: { ...type.body, color: colors.danger, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    color: colors.text,
    ...type.body,
  },
});
