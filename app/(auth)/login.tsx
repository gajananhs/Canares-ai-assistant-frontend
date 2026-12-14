import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { ApiError, API_BASE_URL } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { Button, Card, ErrorNote, Field } from '../../src/components/ui';
import { routeAfterSignIn } from '../permissions-onboarding';
import { colors, spacing, type } from '../../src/theme';

export default function Login() {
  const { signIn, busy } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    try {
      await signIn(email, password);
      router.replace(await routeAfterSignIn());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign in failed. Try again.');
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.brand}>CANARES</Text>
          <Text style={styles.sub}>AI Assistant</Text>
        </View>

        <Card>
          <Text style={styles.title}>Sign in</Text>
          <ErrorNote message={error} />
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@canares.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secureTextEntry
            autoComplete="current-password"
            onSubmitEditing={submit}
            returnKeyType="go"
          />
          <Button title="Sign in" onPress={submit} loading={busy} />
          <View style={styles.footer}>
            <Text style={styles.footerText}>No account? </Text>
            <Link href="/(auth)/register" style={styles.link}>
              Create one
            </Link>
          </View>
        </Card>

        <Text style={styles.apiNote}>Backend: {API_BASE_URL}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, maxWidth: 480, width: '100%', alignSelf: 'center' },
  header: { alignItems: 'center', marginBottom: spacing.xl },
  brand: { ...type.h1, color: colors.text, letterSpacing: 4 },
  sub: { ...type.body, color: colors.textMuted, letterSpacing: 2 },
  title: { ...type.h2, color: colors.text, marginBottom: spacing.md },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: spacing.lg },
  footerText: { ...type.small, color: colors.textMuted },
  link: { ...type.small, color: colors.blue500, fontWeight: '600' },
  apiNote: { ...type.small, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg },
});
