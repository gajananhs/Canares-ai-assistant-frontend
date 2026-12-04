import React, { useState } from 'react';
import { Alert, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../src/api/client';
import { reminders as remindersApi } from '../../src/api/endpoints';
import { entityId, type Reminder } from '../../src/api/types';
import { Body, Button, Card, Empty, ErrorNote, Field, H2, Loading, Pill } from '../../src/components/ui';
import { useApi } from '../../src/lib/useApi';
import { colors, radius, spacing, type } from '../../src/theme';

function notify(message: string) {
  if (Platform.OS === 'web') {
    // RN Web has no Alert dialog worth using here.
    console.warn(message);
  } else {
    Alert.alert('Reminders', message);
  }
}

export default function Reminders() {
  const list = useApi<Reminder[]>(() => remindersApi.list(), []);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  /** Sends the raw phrase to /reminders/parse, then creates what came back. */
  async function createFromNaturalText() {
    const phrase = text.trim();
    if (phrase.length < 2) {
      setFormError('Type what you want to be reminded about.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const parsed = await remindersApi.parse(phrase, timezone);
      await remindersApi.create({
        title: parsed.title || phrase,
        scheduledAtUtc: parsed.scheduledAtUtc,
        timezone: parsed.timezone ?? timezone,
        recurrenceRule: parsed.recurrenceRule ?? 'none',
        rawNaturalText: phrase,
      });
      setText('');
      await list.reload({ silent: true });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create the reminder.');
    } finally {
      setSubmitting(false);
    }
  }

  async function complete(reminder: Reminder) {
    try {
      await remindersApi.complete(entityId(reminder));
      await list.reload({ silent: true });
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not update the reminder.');
    }
  }

  async function remove(reminder: Reminder) {
    try {
      await remindersApi.remove(entityId(reminder));
      await list.reload({ silent: true });
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete the reminder.');
    }
  }

  if (list.loading) return <Loading label="Loading reminders…" />;

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={styles.content}
      data={list.data ?? []}
      keyExtractor={(item, index) => entityId(item) || String(index)}
      refreshControl={
        <RefreshControl refreshing={list.refreshing} onRefresh={() => list.reload({ silent: true })} />
      }
      ListHeaderComponent={
        <Card>
          <H2>New reminder</H2>
          <Body muted>Write it the way you&apos;d say it — the assistant works out the time.</Body>
          <View style={{ height: spacing.md }} />
          <ErrorNote message={formError} />
          <Field
            label="Reminder"
            value={text}
            onChangeText={setText}
            placeholder="Call Ramji tomorrow at 10:30"
            onSubmitEditing={createFromNaturalText}
            returnKeyType="done"
          />
          <Button title="Add reminder" onPress={createFromNaturalText} loading={submitting} />
          <ErrorNote message={list.error} />
        </Card>
      }
      ListEmptyComponent={<Empty title="No reminders yet" hint="Add your first one above." />}
      renderItem={({ item }) => {
        const done = item.status === 'completed';
        return (
          <View style={styles.item}>
            <View style={styles.itemMain}>
              <Text style={[styles.itemTitle, done && styles.itemTitleDone]}>{item.title}</Text>
              <Text style={styles.itemMeta}>
                {new Date(item.scheduledAtUtc).toLocaleString()}
                {item.recurrenceRule && item.recurrenceRule !== 'none' ? ` · ${item.recurrenceRule}` : ''}
              </Text>
              <Pill
                text={item.status}
                tone={done ? 'good' : item.status === 'cancelled' ? 'bad' : 'neutral'}
              />
            </View>
            <View style={styles.itemActions}>
              {!done ? (
                <Pressable onPress={() => complete(item)} style={styles.action}>
                  <Text style={styles.actionText}>Done</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => remove(item)} style={styles.action}>
                <Text style={[styles.actionText, styles.actionDanger]}>Delete</Text>
              </Pressable>
            </View>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  item: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.lg,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  itemMain: { flex: 1, gap: spacing.xs },
  itemTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  itemTitleDone: { textDecorationLine: 'line-through', color: colors.textMuted },
  itemMeta: { ...type.small, color: colors.textMuted },
  itemActions: { gap: spacing.sm, alignItems: 'flex-end' },
  action: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
  actionText: { ...type.small, color: colors.blue500, fontWeight: '600' },
  actionDanger: { color: colors.danger },
});
