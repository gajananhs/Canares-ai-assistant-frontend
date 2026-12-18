import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Text } from './Text';
import { colors, spacing, type } from '../theme';

/**
 * Three overlapping diamonds, echoing the Canares "Union" mark — the one
 * recurring brand motif, reused everywhere the wordmark appears rather than
 * redrawn per screen. `size` scales the whole cluster.
 */
export function BrandMark({ size = 10, style }: { size?: number; style?: ViewStyle }) {
  const overlap = size * 0.4;
  return (
    <View style={[{ flexDirection: 'row' }, style]}>
      <View style={{ width: size, height: size, backgroundColor: colors.blue500, transform: [{ rotate: '45deg' }], marginRight: -overlap }} />
      <View
        style={{
          width: size,
          height: size,
          backgroundColor: colors.blue400,
          transform: [{ rotate: '45deg' }],
          marginTop: overlap,
          marginRight: -overlap,
        }}
      />
      <View
        style={{ width: size, height: size, backgroundColor: colors.text, opacity: 0.22, transform: [{ rotate: '45deg' }], marginTop: -overlap }}
      />
    </View>
  );
}

/**
 * The Canares wordmark, identical to the one on the loading screen:
 * the brand mark over "CANARES" over "AI Assistant", centred, in wide-tracked type.
 */
export function Logo({ style }: { style?: ViewStyle }) {
  return (
    <View style={[styles.root, style]} accessibilityRole="header">
      <BrandMark size={11} style={styles.mark} />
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
