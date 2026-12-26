import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../../src/components/Text';
import { useAuth } from '../../src/auth/AuthContext';
import { SettingsPage, StatusPill, WideButton } from '../../src/components/SettingsCommon';
import { isPlaceholderEmail } from '../../src/lib/phoneGate';
import { colors, spacing, type } from '../../src/theme';

/** One labelled fact, with its status and action underneath when it has one. */
function Line({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <View style={styles.line}>
      <View style={styles.lineTop}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value} numberOfLines={2}>
          {value}
        </Text>
      </View>
      {children ? <View style={styles.lineStatus}>{children}</View> : null}
    </View>
  );
}

function Link({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8}>
      <Text style={styles.link}>{title}</Text>
    </Pressable>
  );
}

export default function AccountSettings() {
  const { user, signOut, busy } = useAuth();
  const router = useRouter();
  const phoneOnly = isPlaceholderEmail(user?.email);
  const initials = (user?.name ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  async function handleSignOut() {
    await signOut();
    router.replace('/(auth)/login');
  }

  return (
    <SettingsPage
      title="Account"
      footer={
        <WideButton
          outline
          icon="sign-out-alt"
          title={busy ? 'Signing out…' : 'Sign out'}
          onPress={() => void handleSignOut()}
          disabled={busy}
        />
      }
    >
      <View style={styles.who}>
        <View style={styles.avatar}>
          <Text style={styles.initials}>{initials || '?'}</Text>
        </View>
        <View style={styles.whoText}>
          <Text style={styles.name}>{user?.name ?? '—'}</Text>
          {user?.role ? <StatusPillPlain text={user.role} /> : null}
        </View>
      </View>

      <View>
        <Line label="Name" value={user?.name ?? '—'} />
        {/* A phone-only account has no email of its own — the backend stores a
            placeholder address for it, which is not something to show or verify. */}
        <Line label="Email" value={phoneOnly ? 'None (signed in with phone)' : (user?.email ?? '—')}>
          {phoneOnly ? null : (
            <>
              <StatusPill text={user?.emailVerified ? 'Verified' : 'Not verified'} tone={user?.emailVerified ? 'good' : 'warn'} />
              {!user?.emailVerified && user?.email ? (
                <Link title="Verify now" onPress={() => router.push({ pathname: '/(auth)/verify-email', params: { email: user.email } })} />
              ) : null}
            </>
          )}
        </Line>
        <Line label="Mobile number" value={user?.phoneNumber ?? 'Not added'}>
          <StatusPill text={user?.phoneVerified ? 'Confirmed' : 'Not confirmed'} tone={user?.phoneVerified ? 'good' : 'warn'} />
          <Link
            title={user?.phoneVerified ? 'Change' : 'Confirm now'}
            onPress={() => router.push({ pathname: '/verify-phone', params: { from: 'settings' } })}
          />
        </Line>
        <Line label="Role" value={user?.role ?? '—'} />
        <Line label="Timezone" value={user?.timezone ?? '—'} />
      </View>
    </SettingsPage>
  );
}

/** The role under the name: a plain grey label with no status mark. */
function StatusPillPlain({ text }: { text: string }) {
  return (
    <View style={styles.role}>
      <Text style={styles.roleText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.blue100, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 19, fontWeight: '600', color: colors.blue500 },
  whoText: { flex: 1, gap: 6 },
  name: { ...type.h2, fontSize: 18 },
  role: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.surfaceAlt },
  roleText: { ...type.small, color: colors.textMuted },
  line: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.borderSoft, gap: 8 },
  lineTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg },
  lineStatus: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.md },
  label: { ...type.body, color: colors.textMuted },
  value: { ...type.body, color: colors.text, flexShrink: 1, textAlign: 'right' },
  link: { ...type.body, fontWeight: '600', color: colors.blue500 },
});
