import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { Stack, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { Card, Pill } from '../../src/components/ui';
import { Row, SettingsBackButton } from '../../src/components/SettingsCommon';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, spacing, type } from '../../src/theme';

export default function AccountSettings() {
  const { user } = useAuth();
  const router = useRouter();
  const contentWidth = useContentWidth();

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      <Stack.Screen options={{ title: 'Account', headerLeft: () => <SettingsBackButton /> }} />
      <Card>
        <Row label="Name" value={user?.name ?? '—'} />
        <Row label="Email" value={user?.email ?? '—'} />
        <Row label="Role" value={user?.role ?? '—'} />
        <Row label="Timezone" value={user?.timezone ?? '—'} />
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
