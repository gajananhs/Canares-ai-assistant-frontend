import 'react-native-gesture-handler';
import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../src/auth/AuthContext';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { NotificationAlerts } from '../src/components/NotificationAlerts';
import { colors, themeMode } from '../src/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
      <AuthProvider>
        <NotificationAlerts />
        <StatusBar style={themeMode === 'light' ? 'dark' : 'light'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surfaceSunken },
            headerShadowVisible: false,
            headerTintColor: colors.text,
            headerTitleStyle: { fontWeight: '600', fontSize: 15 },
            contentStyle: { backgroundColor: colors.surfaceAlt },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          {/* Public: Meta must be able to fetch this without a login. */}
          <Stack.Screen name="privacy" options={{ title: 'Privacy Policy' }} />
        </Stack>
      </AuthProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
