import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { AuthLogoMark } from './AuthCard';
import { Text } from './Text';
import { colors, spacing, type } from '../theme';

/**
 * The Canares wordmark, identical to the one on the loading screen:
 * the app icon's mark over "CANARES" over "AI Assistant", centred, in wide-tracked type.
 */
export function Logo({ style }: { style?: ViewStyle }) {
  return (
    <View style={[styles.root, style]} accessibilityRole="header">
      <View style={styles.mark}>
        <AuthLogoMark size={52} />
      </View>
      <Text style={styles.brand}>CANARES</Text>
      <Text style={styles.sub}>AI Assistant</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  mark: { marginBottom: spacing.sm },
  brand: { ...type.h1, color: colors.text, letterSpacing: 4 },
  sub: { ...type.body, color: colors.textMuted, letterSpacing: 2, marginTop: spacing.xs },
});
