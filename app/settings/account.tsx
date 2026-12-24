import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { Stack, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { Card, Pill } from '../../src/components/ui';
import { Row } from '../../src/components/SettingsCommon';
import { isPlaceholderEmail } from '../../src/lib/phoneGate';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, spacing, type } from '../../src/theme';

export default function AccountSettings() {
  const { user } = useAuth();
  const router = useRouter();
  const contentWidth = useContentWidth();
  const phoneOnly = isPlaceholderEmail(user?.email);

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      <Stack.Screen options={{ title: 'Account' }} />
      <Card>
        <Row label="Name" value={user?.name ?? '—'} />
        {/* A phone-only account has no email of its own — the backend stores a
            placeholder address for it, which is not something to show or verify. */}
        <Row label="Email" value={phoneOnly ? 'None (signed in with phone)' : (user?.email ?? '—')} />
        <Row label="Mobile number" value={user?.phoneNumber ?? 'Not added'} />
        <Row label="Role" value={user?.role ?? '—'} />
        <Row label="Timezone" value={user?.timezone ?? '—'} />
        <View style={styles.emailVerifyRow}>
          <Pill
            text={user?.phoneVerified ? 'Mobile number confirmed' : 'Mobile number not confirmed'}
            tone={user?.phoneVerified ? 'good' : 'warn'}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/verify-phone', params: { from: 'settings' } })}
            hitSlop={8}
          >
            <Text style={styles.verifyNowLink}>{user?.phoneVerified ? 'Change' : 'Confirm now'}</Text>
          </Pressable>
        </View>
        {phoneOnly ? null : (
        <View style={styles.emailVerifyRow}>
          <Pill
            text={user?.emailVerified ? 'Email verified' : 'Email not verified'}
            tone={user?.emailVerified ? 'good' : 'warn'}
          />
          {!user?.emailVerified && user?.email ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/(auth)/verify-email', params: { email: user.email } })}
              hitSlop={8}
            >
              <Text style={styles.verifyNowLink}>Verify now</Text>
            </Pressable>
          ) : null}
        </View>
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  emailVerifyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  verifyNowLink: { ...type.small, fontWeight: '600', color: colors.blue500 },
});
