import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { colors, spacing, type } from '../theme';

/**
 * The Canares wordmark, identical to the one on the loading screen:
 * "CANARES" over "AI Assistant", centred, in wide-tracked type.
 */
export function Logo({ style }: { style?: ViewStyle }) {
  return (
    <View style={[styles.root, style]} accessibilityRole="header">
      <Text style={styles.brand}>CANARES</Text>
      <Text style={styles.sub}>AI Assistant</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  brand: { ...type.h1, color: colors.text, letterSpacing: 4 },
  sub: { ...type.body, color: colors.textMuted, letterSpacing: 2, marginTop: spacing.xs },
});
