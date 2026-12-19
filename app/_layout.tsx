import 'react-native-gesture-handler';
import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../src/auth/AuthContext';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { NotificationAlerts } from '../src/components/NotificationAlerts';
import { colors } from '../src/theme';

export default function RootLayout() {
  return (
    // Required for react-native-gesture-handler's Pan/Swipeable gestures
    // (the (tabs) layout's swipe-between-tabs gesture included) to track
    // touches reliably on Android — without it a pan can silently miss
    // touches that start outside whatever view last requested the native
    // gesture responder.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
        <AuthProvider>
          <NotificationAlerts />
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.page },
              headerShadowVisible: false,
              headerTintColor: colors.text,
              headerTitleStyle: { fontWeight: '600', fontSize: 15 },
              contentStyle: { backgroundColor: colors.page },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            {/* Public: the link in a password-reset email opens this signed out. */}
            <Stack.Screen name="reset-password" options={{ headerShown: false }} />
            {/* Public: Meta must be able to fetch this without a login. */}
            <Stack.Screen name="privacy" options={{ title: 'Privacy Policy' }} />
          </Stack>
        </AuthProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
