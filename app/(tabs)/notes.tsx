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
import { Body, Button, Empty, H2, Loading } from '../../src/components/ui';
import {
  matchesQuery,
  newNoteId,
  noteHeading,
  notePreview,
  removeNote,
  upsertNote,
  type Note,
} from '../../src/lib/notes';
import { loadNotes, saveNotes } from '../../src/lib/notesStore';
import { colors, radius, spacing, type } from '../../src/theme';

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
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Note | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadNotes().then((loaded) => {
      if (!cancelled) {
        setNotes(loaded);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => () => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
  }, []);

  /** Writes the list to the device and keeps the screen in step with it. */
  const persist = useCallback((next: Note[]) => {
    setNotes(next);
    void saveNotes(next);
  }, []);

  const flash = useCallback((message: string) => {
    setSaved(message);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(null), 2500);
  }, []);

  function startNew() {
    setEditing({
      id: newNoteId(),
      title: '',
      body: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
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

  const canSave = title.trim().length > 0 || body.trim().length > 0;
  const isNew = editing ? !notes.some((n) => n.id === editing.id) : false;

  function save() {
    if (!editing || !canSave) return;
    persist(
      upsertNote(notes, {
        ...editing,
        title: title.trim(),
        body,
        updatedAt: new Date().toISOString(),
      })
    );
    flash(isNew ? 'Note added.' : 'Note updated.');
    cancel();
  }

  function remove(id: string) {
    persist(removeNote(notes, id));
    flash('Note deleted.');
    if (editing?.id === id) cancel();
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

          <View style={styles.editorActions}>
            <Button title="Save" size="small" onPress={save} disabled={!canSave} />
            <Button title="Cancel" variant="ghost" size="small" onPress={cancel} />
            {!isNew ? (
              <Button
                title="Delete"
                variant="linkDanger"
                size="small"
                onPress={() => remove(editing.id)}
              />
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.listHead}>
        <Button title="New note" size="small" onPress={startNew} />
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
        <Empty title="No notes yet" hint="Press New note to write your first one." />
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
        <Body muted>
          Notes are stored on this device only — they will not appear on your other devices.
        </Body>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  listHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  saved: { ...type.small, color: colors.successText },
  search: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    color: colors.text,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    ...type.body,
  },
  row: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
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
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    color: colors.text,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    ...type.body,
    fontWeight: '600',
  },
  bodyInput: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    color: colors.text,
    padding: spacing.sm,
    minHeight: 260,
    ...type.body,
  },
  editorActions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
});
