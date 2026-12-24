import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { Stack } from 'expo-router';
import { APP_WEB_URL } from '../../src/api/client';
import { whatsappEmbeddedSignup } from '../../src/api/endpoints';
import type { WhatsappTenantAccount } from '../../src/api/types';
import { Body, Button, Card, Pill } from '../../src/components/ui';
import { SettingsSubpageHeader } from '../../src/components/SettingsCommon';
import { storage, STORAGE_KEYS } from '../../src/lib/storage';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, spacing, type } from '../../src/theme';

/**
 * Meta Embedded Signup entry point: links a customer's *own* WhatsApp
 * number into CanaresAI (multi-tenant SaaS onboarding) — distinct from the
 * "Agent on WhatsApp" screen, which links this account's own personal
 * number as an agent channel. The signup flow itself needs the Facebook JS
 * SDK, which only runs on a real web page (see app/whatsapp-connect.tsx), so
 * this screen just opens that page with the current access token in the URL
 * fragment and refreshes the connected-accounts list when the app comes
 * back to the front.
 */
export default function WhatsappBusinessSettings() {
  const contentWidth = useContentWidth();
  const [accounts, setAccounts] = useState<WhatsappTenantAccount[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [opening, setOpening] = useState(false);

  const refresh = useCallback(() => {
    whatsappEmbeddedSignup
      .accounts()
      .then((list) => {
        setAccounts(list);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  async function connect() {
    setOpening(true);
    try {
      const token = await storage.get(STORAGE_KEYS.accessToken);
      const url = `${APP_WEB_URL}/whatsapp-connect${token ? `#token=${encodeURIComponent(token)}` : ''}`;
      await Linking.openURL(url);
    } finally {
      setOpening(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Stack.Screen options={{ title: 'WhatsApp for customers', headerShown: false }} />
      <SettingsSubpageHeader title="WhatsApp for customers" />
      <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      <Card>
        <View style={{ marginBottom: spacing.sm }}>
          <Body muted>
            Let a customer business connect their own WhatsApp number to CanaresAI, so they message through their
            own number rather than yours.
          </Body>
        </View>
        {accounts === null ? (
          <Body muted>{loadFailed ? 'Could not check connected numbers.' : 'Checking…'}</Body>
        ) : (
          <>
            {accounts.length === 0 ? (
              <Pill text="No customer numbers connected yet" tone="neutral" />
            ) : (
              accounts.map((acc) => (
                <View key={acc.phoneNumberId} style={styles.row}>
                  <Text style={styles.rowLabel}>{acc.verifiedName || acc.displayPhoneNumber || acc.phoneNumberId}</Text>
                  <Pill
                    text={acc.status === 'active' ? 'Active' : acc.status === 'pending' ? 'Pending' : 'Disabled'}
                    tone={acc.status === 'active' ? 'good' : acc.status === 'pending' ? 'neutral' : 'bad'}
                  />
                </View>
              ))
            )}
            <View style={{ marginTop: spacing.sm }}>
              <Button title="Connect a customer's WhatsApp number" onPress={connect} loading={opening} />
            </View>
          </>
        )}
      </Card>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  row: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowLabel: { ...type.small, color: colors.textMuted },
});
