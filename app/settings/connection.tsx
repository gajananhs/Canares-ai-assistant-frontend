import React from 'react';
import Constants from 'expo-constants';
import { API_BASE_URL } from '../../src/api/client';
import { Row, SettingsCard, SettingsPage } from '../../src/components/SettingsCommon';
import { colors, spacing } from '../../src/theme';

export default function ConnectionSettings() {
  return (
    <SettingsPage title="Connection">
      <SettingsCard>
        <Row label="API" value={API_BASE_URL} />
        <Row label="App version" value={Constants.expoConfig?.version ?? '0.1.0'} />
      </SettingsCard>
    </SettingsPage>
  );
}
