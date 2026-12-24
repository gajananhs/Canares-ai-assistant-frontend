import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import Constants from 'expo-constants';
import { API_BASE_URL } from '../../src/api/client';
import { Card } from '../../src/components/ui';
import { Row, SettingsBackButton } from '../../src/components/SettingsCommon';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, spacing } from '../../src/theme';

export default function ConnectionSettings() {
  const contentWidth = useContentWidth();
  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      <Stack.Screen options={{ title: 'Connection', headerLeft: () => <SettingsBackButton /> }} />
      <Card>
        <Row label="API" value={API_BASE_URL} />
        <Row label="App version" value={Constants.expoConfig?.version ?? '0.1.0'} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
});
