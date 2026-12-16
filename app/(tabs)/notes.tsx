import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Body, Button, Empty, ErrorNote, H2, Loading } from '../../src/components/ui';
import { notes as notesApi } from '../../src/api/endpoints';
import { friendlyError } from '../../src/lib/errors';
import {
  matchesQuery,
  noteHeading,
  notePreview,
  sortNotes,
  type Note,
} from '../../src/lib/notes';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function Notes() {
  const tabBarHeight = useBottomTabBarHeight();
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Note | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Notes live on the server, scoped to the signed-in account. They were
   * briefly kept in browser storage, which meant two people sharing a
   * browser shared one set of notes.
   */
  const reload = useCallback(async () => {
    try {
      const rows = await notesApi.list();
      setNotes(
        sortNotes(
          rows.map((n) => ({
            id: String(n._id ?? n.id),
            title: n.title ?? '',
            body: n.body ?? '',
            createdAt: n.createdAt,
            updatedAt: n.updatedAt,
          }))
        )
      );
      setError(null);
    } catch (err) {
      setError(friendlyError(err, 'Could not load your notes.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => () => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
  }, []);

  const flash = useCallback((message: string) => {
    setSaved(message);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(null), 2500);
  }, []);

  function startNew() {
    // An empty id marks a note that does not exist on the server yet.
    setEditing({ id: '', title: '', body: '', createdAt: '', updatedAt: '' });
    setTitle('');
    setBody('');
  }

  function startEdit(note: Note) {
    setEditing(note);
    setTitle(note.title);
    setBody(note.body);
  }

  function cancel() {
    setEditing(null);
    setTitle('');
    setBody('');
  }

  const canSave = (title.trim().length > 0 || body.trim().length > 0) && !busy;
  const isNew = !editing?.id;

  async function save() {
    if (!editing || !canSave) return;
    setBusy(true);
    setError(null);
    try {
      if (isNew) await notesApi.create({ title: title.trim(), body });
      else await notesApi.update(editing.id, { title: title.trim(), body });
      await reload();
      flash(isNew ? 'Note added.' : 'Note updated.');
      cancel();
    } catch (err) {
      setError(friendlyError(err, 'Could not save the note.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await notesApi.remove(id);
      await reload();
      flash('Note deleted.');
      if (editing?.id === id) cancel();
    } catch (err) {
      setError(friendlyError(err, 'Could not delete the note.'));
    } finally {
      setBusy(false);
    }
  }

  const visible = useMemo(() => notes.filter((n) => matchesQuery(n, query)), [notes, query]);

  if (loading) return <Loading label="Loading notes…" />;

  if (editing) {
    return (
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.editorHead}>
            <H2>{isNew ? 'New note' : 'Edit note'}</H2>
            <Text style={styles.stamp}>{isNew ? '' : `Edited ${when(editing.updatedAt)}`}</Text>
          </View>

          <TextInput
            style={styles.titleInput}
            value={title}
            onChangeText={setTitle}
            placeholder="Title"
            placeholderTextColor={colors.textMuted}
            maxLength={200}
          />
          <TextInput
            style={styles.bodyInput}
            value={body}
            onChangeText={setBody}
            placeholder="Write your note…"
            placeholderTextColor={colors.textMuted}
            multiline
            textAlignVertical="top"
          />

          {error ? <ErrorNote message={error} /> : null}

          <View style={styles.editorActions}>
            <Button title={busy ? 'Saving…' : 'Save'} size="small" onPress={() => void save()} disabled={!canSave} />
            <Button title="Cancel" variant="ghost" size="small" onPress={cancel} />
            {!isNew ? (
              <Button
                title="Delete"
                variant="linkDanger"
                size="small"
                onPress={() => void remove(editing.id)}
              />
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // Android app only: the "New note" button is replaced by a round FAB
  // with a note icon (below). Web keeps the inline button, since there's
  // no bottom tab bar for a FAB to sit above and desktop users expect it
  // in the header row.
  const isNativeApp = Platform.OS !== 'web';

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={[styles.content, isNativeApp && { paddingBottom: tabBarHeight + 88 }]}
      >
        <View style={styles.listHead}>
          {!isNativeApp ? <Button title="New note" size="small" onPress={startNew} /> : null}
          {saved ? <Text style={styles.saved}>{saved}</Text> : null}
        </View>

        {notes.length > 0 ? (
          <TextInput
            style={styles.search}
            value={query}
            onChangeText={setQuery}
            placeholder="Search notes"
            placeholderTextColor={colors.textMuted}
          />
        ) : null}

        {notes.length === 0 ? (
          <Empty
            title="No notes yet"
            hint={isNativeApp ? 'Press the 📝 button to write your first one.' : 'Press New note to write your first one.'}
          />
        ) : visible.length === 0 ? (
          <Empty title="Nothing matches" hint="Try a different word." />
        ) : (
          visible.map((note) => (
            <Pressable
              key={note.id}
              accessibilityRole="button"
              onPress={() => startEdit(note)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <Text style={styles.rowTitle}>{noteHeading(note)}</Text>
              {notePreview(note) ? (
                <Text style={styles.rowPreview} numberOfLines={2}>
                  {notePreview(note)}
                </Text>
              ) : null}
              <Text style={styles.rowStamp}>{when(note.updatedAt)}</Text>
            </Pressable>
          ))
        )}

        {notes.length > 0 ? (
          <Body muted>Notes are saved to your account and follow you across devices.</Body>
        ) : null}
      </ScrollView>

      {isNativeApp ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New note"
          onPress={startNew}
          style={({ pressed }) => [styles.fab, { bottom: tabBarHeight + spacing.lg }, pressed && styles.fabPressed]}
        >
          <Text style={styles.fabIcon}>📝</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  listHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, justifyContent: 'flex-end' },
  saved: { ...type.small, color: colors.successText },
  search: {
    ...edge,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    color: colors.text,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    ...type.body,
  },
  row: {
    ...edge,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  rowPreview: { ...type.small, color: colors.textMuted },
  rowStamp: { ...type.small, color: colors.textMuted, marginTop: 2 },
  editorHead: { gap: 2 },
  stamp: { ...type.small, color: colors.textMuted },
  titleInput: {
    ...edge,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    color: colors.text,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    ...type.body,
    fontWeight: '600',
  },
  bodyInput: {
    ...edge,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    color: colors.text,
    padding: spacing.sm,
    minHeight: 260,
    ...type.body,
  },
  editorActions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'flex-end' },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.blue500,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lifted,
  },
  fabPressed: { backgroundColor: colors.blue400 },
  fabIcon: { fontSize: 28, color: colors.textOnDark, fontWeight: '600' },
});
