import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { Button, Card, ErrorNote, Field } from '../../src/components/ui';
import { routeAfterSignIn } from '../permissions-onboarding';
import { colors, spacing, type } from '../../src/theme';

export default function Register() {
  const { signUp, busy } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (name.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    try {
      await signUp({ name, email, password });
      router.replace(await routeAfterSignIn());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the account.');
    }
  }

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.brand}>CANARES</Text>
          <Text style={styles.sub}>AI Assistant</Text>
        </View>

        <Card>
          <Text style={styles.title}>Create account</Text>
          <ErrorNote message={error} />
          <Field label="Full name" value={name} onChangeText={setName} placeholder="Gajanan H S" autoComplete="name" />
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
            placeholder="At least 8 characters"
            secureTextEntry
            autoComplete="new-password"
            onSubmitEditing={submit}
            returnKeyType="go"
          />
          <Button title="Create account" onPress={submit} loading={busy} />
          <View style={styles.footer}>
            <Text style={styles.footerText}>Already registered? </Text>
            <Link href="/(auth)/login" style={styles.link}>
              Sign in
            </Link>
          </View>
        </Card>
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
});
