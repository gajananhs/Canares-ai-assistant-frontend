import React from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../src/auth/AuthContext';
import { colors, spacing, type } from '../src/theme';

/** Entry gate: wait for the stored session, then route to tabs or login. */
export default function Index() {
  const { user, initializing } = useAuth();

  if (initializing) {
    return (
      <View style={styles.splash}>
        <Text style={styles.brand}>CANARES</Text>
        <Text style={styles.sub}>AI Assistant</Text>
        <ActivityIndicator color={colors.blue400} style={{ marginTop: spacing.xl }} />
      </View>
    );
  }

  return <Redirect href={user ? '/(tabs)' : '/(auth)/login'} />;
}

const styles = StyleSheet.create({
  splash: { flex: 1, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  brand: { ...type.h1, color: colors.textOnDark, letterSpacing: 4 },
  sub: { ...type.body, color: colors.textOnDarkMuted, letterSpacing: 2, marginTop: spacing.xs },
});
