import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../src/api/client';
import { calls as callsApi } from '../../src/api/endpoints';
import { entityId, type Call, type Contact } from '../../src/api/types';
import { Body, Button, Card, Empty, ErrorNote, Field, H2, IconHeading, Loading, Pill } from '../../src/components/ui';
import { useApi } from '../../src/lib/useApi';
import { colors, radius, spacing, type, edge } from '../../src/theme';
import { Phone, Users } from 'lucide-react-native';

export default function Calls() {
  const data = useApi(
    async () => {
      const [callsRes, contactsRes] = await Promise.allSettled([callsApi.list(), callsApi.contacts()]);
      return {
        calls: callsRes.status === 'fulfilled' ? callsRes.value : [],
        contacts: contactsRes.status === 'fulfilled' ? contactsRes.value : [],
      };
    },
    []
  );

  const [callerNumber, setCallerNumber] = useState('');
  const [utterance, setUtterance] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<string | null>(null);

  /** Exercises the AI call assistant without wiring up telephony. */
  async function simulate() {
    setSimError(null);
    setSimResult(null);
    if (callerNumber.trim().length < 5) {
      setSimError('Enter the caller number (e.g. +919876543210).');
      return;
    }
    if (utterance.trim().length < 3) {
      setSimError('Enter what the caller says.');
      return;
    }
    setSimulating(true);
    try {
      const call = await callsApi.simulate({
        callerNumber: callerNumber.trim(),
        utterance: utterance.trim(),
      });
      setSimResult(call.summary ?? 'Call handled. Pull down to refresh the log.');
      setUtterance('');
      await data.reload({ silent: true });
    } catch (err) {
      setSimError(err instanceof ApiError ? err.message : 'Simulation failed.');
    } finally {
      setSimulating(false);
    }
  }

  if (data.loading) return <Loading label="Loading calls…" />;

  const callLog: Call[] = data.data?.calls ?? [];
  const contacts: Contact[] = data.data?.contacts ?? [];

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />}
    >
      <ErrorNote message={data.error} />

      <Card>
        <IconHeading icon={<Phone size={15} color={colors.accent} />}>Try the call assistant</IconHeading>
        <Body muted>Type what a caller would say and the backend handles it as a real call.</Body>
        <View style={{ height: spacing.md }} />
        <ErrorNote message={simError} />
        <Field
          label="Caller number"
          value={callerNumber}
          onChangeText={setCallerNumber}
          placeholder="+919876543210"
          keyboardType="phone-pad"
          inputMode="tel"
        />
        <Field
          label="What they say"
          value={utterance}
          onChangeText={setUtterance}
          placeholder="I need a quote for 200 metres of QUICKAIR 40 mm pipe"
          multiline
          numberOfLines={3}
          style={styles.multiline}
        />
        <Button title="Simulate call" onPress={simulate} loading={simulating} size="small" />
        {simResult ? (
          <View style={styles.result}>
            <Text style={styles.resultLabel}>Assistant</Text>
            <Text style={styles.resultText}>{simResult}</Text>
          </View>
        ) : null}
      </Card>

      <Card>
        <IconHeading icon={<Phone size={15} color={colors.accent} />}>Call log</IconHeading>
        {callLog.length === 0 ? (
          <Empty title="No calls yet" hint="Run a simulation above to see one here." />
        ) : (
          callLog.map((call, i) => (
            <View key={entityId(call) || String(i)} style={styles.row}>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle}>{call.callerNumber}</Text>
                <Text style={styles.rowMeta}>
                  {call.createdAt ? new Date(call.createdAt).toLocaleString() : '—'}
                  {typeof call.durationSeconds === 'number' ? ` · ${call.durationSeconds}s` : ''}
                </Text>
                {call.summary ? <Text style={styles.rowBody}>{call.summary}</Text> : null}
              </View>
              {call.status ? <Pill text={call.status} /> : null}
            </View>
          ))
        )}
      </Card>

      <Card>
        <IconHeading icon={<Users size={15} color={colors.accent} />}>Contacts</IconHeading>
        {contacts.length === 0 ? (
          <Body muted>No VIP contacts configured.</Body>
        ) : (
          contacts.map((contact, i) => (
            <View key={entityId(contact) || String(i)} style={styles.row}>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle}>{contact.name}</Text>
                <Text style={styles.rowMeta}>{contact.phoneNumber}</Text>
              </View>
              <Pill text={contact.vipRouting} />
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  multiline: { minHeight: 84, textAlignVertical: 'top' },
  result: {
    ...edge,
    marginTop: spacing.md,
    backgroundColor: colors.blue100,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  resultLabel: { ...type.label, color: colors.blue500, textTransform: 'uppercase' },
  resultText: { ...type.body, color: colors.text },
  row: {
    borderBottomWidth: 1, borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowMain: { flex: 1, gap: 2 },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  rowMeta: { ...type.small, color: colors.textMuted },
  rowBody: { ...type.small, color: colors.text, marginTop: spacing.xs },
});
