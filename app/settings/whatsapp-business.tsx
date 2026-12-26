import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { Text } from '../../src/components/Text';
import { APP_WEB_URL } from '../../src/api/client';
import { whatsappEmbeddedSignup } from '../../src/api/endpoints';
import type { WhatsappTenantAccount } from '../../src/api/types';
import { Body } from '../../src/components/ui';
import { storage, STORAGE_KEYS } from '../../src/lib/storage';
import { SettingsCard, SettingsPage, StatusPill, WideButton } from '../../src/components/SettingsCommon';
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

  const connected = !!accounts?.some((acc) => acc.status === 'active');

  return (
    <SettingsPage title="WhatsApp for customers">
      <SettingsCard>
        <FontAwesome5 name="whatsapp" brand size={30} color="#25D366" />
        {accounts === null ? (
          <Body muted>{loadFailed ? 'Could not check connected numbers.' : 'Checking…'}</Body>
        ) : (
          <>
            <StatusPill text={connected ? 'Connected' : 'Not connected'} tone={connected ? 'good' : 'neutral'} />
            <Text style={styles.count}>{`Customer numbers: ${accounts.length}`}</Text>
            {accounts.map((acc) => (
              <View key={acc.phoneNumberId} style={styles.row}>
                <Text style={styles.rowLabel}>{acc.verifiedName || acc.displayPhoneNumber || acc.phoneNumberId}</Text>
                <StatusPill
                  text={acc.status === 'active' ? 'Active' : acc.status === 'pending' ? 'Pending' : 'Disabled'}
                  tone={acc.status === 'active' ? 'good' : acc.status === 'pending' ? 'neutral' : 'bad'}
                />
              </View>
            ))}
          </>
        )}
        <WideButton icon="link" title="Connect number" onPress={() => void connect()} loading={opening} />
      </SettingsCard>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  row: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowLabel: { ...type.body, color: colors.textMuted },
  count: { ...type.body, color: colors.text },
});
