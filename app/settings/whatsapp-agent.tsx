import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { Stack } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { whatsappLink } from '../../src/api/endpoints';
import { Body, Button, Card, ErrorNote, Loading, Pill } from '../../src/components/ui';
import { Row, SettingsSubpageHeader, SettingsToggle } from '../../src/components/SettingsCommon';
import { BellIcon, CheckCircleIcon } from '../../src/components/SettingsIcons';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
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
  const contentWidth = useContentWidth();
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
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Stack.Screen options={{ title: 'Agent on WhatsApp', headerShown: false }} />
      <SettingsSubpageHeader title="Agent on WhatsApp" />
      <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      <ErrorNote message={data.error} />
      <Card>
        <Body muted>
          Message Canares AI directly on WhatsApp — same assistant, same memory and documents as here in the app.
        </Body>

        <View style={{ marginTop: spacing.sm }}>
          <Pill
            text={isVerified ? 'Connected' : link?.status === 'pending' ? 'Code sent — reply on WhatsApp' : 'Not connected'}
            tone={isVerified ? 'good' : link?.status === 'pending' ? 'warn' : 'neutral'}
          />
        </View>

        {isVerified && link?.phone ? (
          <>
            <Row label="Number" value={`+${link.phone}`} />
            <SettingsToggle
              icon={<CheckCircleIcon size={20} />}
              label="Notify me when a task finishes"
              value={link.notifyOnRunCompleted}
              onValueChange={(v) => handleToggle('notifyOnRunCompleted', v)}
            />
            <SettingsToggle
              icon={<BellIcon size={20} />}
              label="Ask me for approval before it acts"
              value={link.notifyOnApprovalRequired}
              onValueChange={(v) => handleToggle('notifyOnApprovalRequired', v)}
              isLast
            />
            <View style={{ marginTop: spacing.md, alignItems: 'flex-end' }}>
              <Button title="Unlink this number" variant="linkDanger" onPress={handleUnlink} loading={busy} />
            </View>
          </>
        ) : (
          <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
            {sentTo ? (
              <Body muted>
                We sent a 6-digit code to +{sentTo} on WhatsApp. Reply with that code, from that number, to finish
                connecting — this screen will update once it's confirmed.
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
            <Button
              title={sentTo ? 'Resend code' : 'Send verification code'}
              onPress={handleRequest}
              loading={busy}
              disabled={!sentTo && phone.trim().length < 8}
            />
          </View>
        )}

        <ErrorNote message={error} />
      </Card>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  rowLabel: { ...type.small, color: colors.textMuted },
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
