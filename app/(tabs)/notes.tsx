import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { Body, Button, Empty, ErrorNote, Loading, PinIcon, PlusIcon, SegmentedToggle } from '../../src/components/ui';
import { notes as notesApi } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import { friendlyError } from '../../src/lib/errors';
import {
  matchesQuery,
  noteHeading,
  notePreview,
  sortNotes,
  type Note,
} from '../../src/lib/notes';
import { storage, userScopedKey } from '../../src/lib/storage';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';
import { useNavigation } from 'expo-router';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
import { useBreakpoint } from '../../src/lib/useBreakpoint';

/** Which notes are pinned is purely a local, per-device preference — the
 *  backend's notes endpoint only knows title/body (see src/api/endpoints.ts),
 *  so this never round-trips to the server. Scoped by account the same way
 *  as the assistant's thread id, so two people sharing a browser don't share
 *  a pinned set. */
const PINNED_NOTES_KEY = 'canaresai.pinnedNotes';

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

/** Full date/time for the open note's meta row, e.g. "17 Dec 2026, 11:38 am". */
function whenFull(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Character count, the one meta number this plain text/title note actually has. */
function charCount(title: string, body: string): number {
  return title.length + body.length;
}

export default function Notes() {
  const tabBarHeight = useBottomTabBarHeight();
  // In a web browser with room for it, notes are laid out as cards, two to a
  // row. The phone app, and a browser window as narrow as a phone, keep the
  // single list.
  const breakpoint = useBreakpoint();
  const twoUp = Platform.OS === 'web' && breakpoint !== 'phone';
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

  const { user } = useAuth();
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());
  const [noteFilter, setNoteFilter] = useState<'all' | 'pinned'>('all');
  const pinnedKey = userScopedKey(PINNED_NOTES_KEY, user?.id);

  useEffect(() => {
    let cancelled = false;
    void storage.get(pinnedKey).then((raw) => {
      if (cancelled) return;
      try {
        const ids = raw ? (JSON.parse(raw) as string[]) : [];
        setPinnedIds(new Set(Array.isArray(ids) ? ids : []));
      } catch {
        setPinnedIds(new Set());
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pinnedKey]);

  const togglePin = useCallback(
    (id: string) => {
      setPinnedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        void storage.set(pinnedKey, JSON.stringify(Array.from(next)));
        return next;
      });
    },
    [pinnedKey]
  );

  // Replaces the plain "Notes" title with an All/Pinned switch, centred in
  // the header the same way Assistant's Chat/Task history toggle is.
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <SegmentedToggle
          options={[
            { value: 'all', label: 'All' },
            { value: 'pinned', label: 'Pinned' },
          ]}
          value={noteFilter}
          onChange={setNoteFilter}
        />
      ),
    });
  }, [navigation, noteFilter]);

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

  const visible = useMemo(() => {
    const matching = notes.filter((n) => matchesQuery(n, query));
    if (noteFilter === 'pinned') return matching.filter((n) => pinnedIds.has(n.id));
    // "All" still surfaces pinned notes first, each group kept in its
    // existing (most-recently-edited-first) order.
    const pinned = matching.filter((n) => pinnedIds.has(n.id));
    const rest = matching.filter((n) => !pinnedIds.has(n.id));
    return [...pinned, ...rest];
  }, [notes, query, noteFilter, pinnedIds]);

  if (loading) return <Loading label="Loading notes…" />;

  if (editing) {
    return (
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.editorTopBar}>
          <Pressable onPress={cancel} style={styles.editorTopAction} disabled={busy}>
            <Text style={styles.editorTopActionText}>Cancel</Text>
          </Pressable>
          <View style={styles.editorTopRight}>
            {!isNew ? (
              <Pressable
                onPress={() => togglePin(editing.id)}
                style={styles.editorTopAction}
                accessibilityRole="button"
                accessibilityLabel={pinnedIds.has(editing.id) ? 'Unpin note' : 'Pin note'}
              >
                <PinIcon size={20} color={colors.blue500} filled={pinnedIds.has(editing.id)} />
              </Pressable>
            ) : null}
            {!isNew ? (
              <Pressable onPress={() => void remove(editing.id)} style={styles.editorTopAction} disabled={busy}>
                <Text style={[styles.editorTopActionText, styles.actionDanger]}>
                  {busy ? 'Deleting…' : 'Delete'}
                </Text>
              </Pressable>
            ) : null}
            <Button title={busy ? 'Saving…' : 'Save'} size="small" onPress={() => void save()} disabled={!canSave} />
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.editorMeta}>
            {isNew ? 'New note' : whenFull(editing.updatedAt)}
            {!isNew ? `  ·  ${charCount(title, body)}` : ''}
          </Text>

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
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + 88 }]}
      >
        <View style={styles.listHead}>
          <Text style={styles.pageSubtitle}>{notes.length} {notes.length === 1 ? 'note' : 'notes'}</Text>
        </View>
        {saved ? <Text style={styles.saved}>{saved}</Text> : null}

        {notes.length > 0 ? (
          <TextInput
            style={styles.search}
            value={query}
            onChangeText={setQuery}
            placeholder="Search notes"
            placeholderTextColor={colors.textMuted}
          />
        ) : null}

        {notes.length === 0 ? null : visible.length === 0 ? (
          <Empty title="Nothing matches" hint="Try a different word." />
        ) : twoUp ? (
          <View style={styles.grid}>
            {Array.from({ length: Math.ceil(visible.length / 2) }, (_, r) => visible.slice(r * 2, r * 2 + 2)).map(
              (pair) => (
                <View key={pair[0].id} style={styles.gridRow}>
                  {pair.map((note) => (
                    <Pressable
                      key={note.id}
                      accessibilityRole="button"
                      onPress={() => startEdit(note)}
                      style={({ pressed }) => [styles.noteCard, pressed && styles.rowPressed]}
                    >
                      <View style={styles.titleRow}>
                        <Text style={[styles.rowTitle, styles.titleRowText]} numberOfLines={1}>
                          {noteHeading(note)}
                        </Text>
                        {/* Indicator only, not a separate control — tap the
                            card and use Pin/Unpin in the editor instead; see
                            the Calls tab's "i" indicator for the same
                            one-Pressable-per-row reasoning. */}
                        {pinnedIds.has(note.id) ? <PinIcon size={14} color={colors.blue500} filled /> : null}
                      </View>
                      <Text style={styles.rowMeta} numberOfLines={1}>
                        {when(note.updatedAt)}
                      </Text>
                      {notePreview(note) ? (
                        <Text style={styles.cardPreview} numberOfLines={3}>
                          {notePreview(note)}
                        </Text>
                      ) : null}
                    </Pressable>
                  ))}
                  {/* An odd note out keeps its half-width instead of stretching. */}
                  {pair.length === 1 ? <View style={styles.gridFiller} /> : null}
                </View>
              )
            )}
          </View>
        ) : (
          <View style={styles.list}>
            {visible.map((note) => (
              <Pressable
                key={note.id}
                accessibilityRole="button"
                onPress={() => startEdit(note)}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <View style={styles.titleRow}>
                  <Text style={[styles.rowTitle, styles.titleRowText]} numberOfLines={1}>
                    {noteHeading(note)}
                  </Text>
                  {pinnedIds.has(note.id) ? <PinIcon size={14} color={colors.blue500} filled /> : null}
                </View>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {when(note.updatedAt)}
                  {notePreview(note) ? `  ${notePreview(note)}` : ''}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {notes.length > 0 ? (
          <Body muted>Notes are saved to your account and follow you across devices.</Body>
        ) : null}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New note"
        onPress={startNew}
        style={({ pressed }) => [styles.fab, { bottom: spacing.lg }, pressed && styles.fabPressed]}
      >
        <PlusIcon size={26} color={colors.blue500} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, paddingBottom: spacing.xl },
  listHead: { marginBottom: spacing.md },
  pageSubtitle: { ...type.small, color: colors.textMuted, marginTop: 2 },
  saved: { ...type.small, color: colors.successText, marginBottom: spacing.sm },
  search: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.pill,
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginBottom: spacing.md,
    ...type.body,
  },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, ...edge, overflow: 'hidden' },
  row: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    gap: 2,
  },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  grid: { gap: spacing.md, marginBottom: spacing.md },
  gridRow: { flexDirection: 'row', gap: spacing.md },
  noteCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 112,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    ...edge,
    padding: spacing.lg,
    gap: 2,
  },
  // Same padding and border as a card, so the two halves of the row measure
  // alike and a lone card is exactly as wide as the ones above it.
  gridFiller: { flex: 1, minWidth: 0, padding: spacing.lg, borderWidth: 1, borderColor: 'transparent' },
  cardPreview: { ...type.small, color: colors.textMuted, marginTop: spacing.xs },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '700' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  titleRowText: { flexShrink: 1 },
  rowMeta: { ...type.small, color: colors.textMuted },
  editorTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    backgroundColor: colors.surface,
  },
  editorTopRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  editorTopAction: { paddingVertical: spacing.xs, paddingHorizontal: spacing.xs },
  editorTopActionText: { ...type.body, color: colors.blue500, fontWeight: '600' },
  actionDanger: { color: colors.danger },
  editorMeta: { ...type.small, color: colors.textMuted, marginBottom: spacing.md },
  titleInput: {
    color: colors.text,
    paddingVertical: spacing.xs,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
  },
  bodyInput: {
    color: colors.text,
    paddingVertical: spacing.sm,
    minHeight: 400,
    ...type.body,
    lineHeight: 22,
  },
  // A soft-tinted rounded square rather than a solid circle — same
  // treatment every "add" FAB in the app now uses (Documents, Reminders,
  // Events, Tasks, WhatsApp), rather than a loud solid-color disc.
  fab: {
    position: 'absolute',
    right: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.blue100,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lifted,
  },
  fabPressed: { backgroundColor: colors.blue200 },
});
