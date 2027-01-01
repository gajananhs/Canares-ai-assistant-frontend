import React from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { AuthLogoMark } from './AuthCard';
import { Text } from './Text';
import { colors, spacing, type } from '../theme';

/**
 * The Canares wordmark. On the web the app icon's mark sits to the left of
 * "CANARES" over "AI Assistant"; elsewhere it sits above them, centred, as on
 * the loading screen.
 */
export function Logo({ style }: { style?: ViewStyle }) {
  const beside = Platform.OS === 'web';
  return (
    <View style={[styles.root, beside && styles.rootBeside, style]} accessibilityRole="header">
      <View style={!beside && styles.mark}>
        <AuthLogoMark size={beside ? 44 : 52} />
      </View>
      <View style={!beside && styles.root}>
        <Text style={[styles.brand, beside && styles.brandBeside]}>CANARES</Text>
        <Text style={[styles.sub, beside && styles.subBeside]}>AI Assistant</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  rootBeside: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  mark: { marginBottom: spacing.sm },
  brand: { ...type.h1, color: colors.text, letterSpacing: 4 },
  sub: { ...type.body, color: colors.textMuted, letterSpacing: 2, marginTop: spacing.xs },
  // Tighter beside the mark, so both fit the width of the side rail.
  brandBeside: { letterSpacing: 2 },
  subBeside: { letterSpacing: 1.5, marginTop: 0 },
});
