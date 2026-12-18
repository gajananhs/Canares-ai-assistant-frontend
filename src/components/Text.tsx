import React from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput } from 'react-native';
import { fontFamily } from '../theme';

/**
 * The app's own Text and TextInput: React Native's, with the app typeface
 * (Roboto, see theme.ts) already applied. React Native has no app-wide
 * default font, and a style that sets only a size or weight would otherwise
 * fall back to whatever face the phone maker ships, so every screen imports
 * these two instead of the bare components. A style can still override the
 * family (the monospace style does); everything else passes straight through,
 * `ref` included.
 */
export function Text(props: React.ComponentProps<typeof RNText>) {
  return <RNText {...props} style={[styles.base, props.style]} />;
}

export function TextInput(props: React.ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...props} style={[styles.base, props.style]} />;
}

const styles = StyleSheet.create({
  base: { fontFamily },
});
