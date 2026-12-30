import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text, TextInput } from '../../src/components/Text';
import { DeleteBar, SelectBox, SelectionHeader, useSelection } from '../../src/components/Selection';
import { NoteBody } from '../../src/components/NoteBody';
import { Button, Empty, ErrorNote, Loading, PlusIcon, SegmentedToggle } from '../../src/components/ui';
import { documents as documentsApi, notes as notesApi } from '../../src/api/endpoints';
import { buildUploadForm, pickDocument, sizeLimitError } from '../../src/lib/documentUpload';
import {
  CATEGORIES,
  joinCategory,
  plainPreview,
  splitCategory,
  toggleCheck,
  toggleLinePrefix,
  wrapSelection,
  type Selection,
} from '../../src/lib/noteFormat';
import { useAuth } from '../../src/auth/AuthContext';
import { friendlyError } from '../../src/lib/errors';
import {
  matchesQuery,
  noteHeading,
  sortNotes,
  type Note,
} from '../../src/lib/notes';
import { storage, userScopedKey } from '../../src/lib/storage';
import { colors, radius, shadow, spacing, type } from '../../src/theme';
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
  // The category is kept apart while a note is open and written back on save.
  const [category, setCategory] = useState<string | null>(null);
  // A saved note opens formatted; tapping the text (or a tool) edits it.
  const [writing, setWriting] = useState(false);
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [selection, setSelection] = useState<Selection | undefined>(undefined);
  const cursor = useRef<Selection>({ start: 0, end: 0 });
  const [attaching, setAttaching] = useState(false);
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
            { value: 'all', label: 'All', icon: 'list' },
            { value: 'pinned', label: 'Pinned', icon: 'thumbtack' },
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

  function open(note: Note) {
    const { text, category: saved } = splitCategory(note.body);
    setEditing(note);
    setTitle(note.title);
    setBody(text);
    setCategory(saved);
    setWriting(!note.id);
    setPast([]);
    setFuture([]);
    setSelection(undefined);
    cursor.current = { start: text.length, end: text.length };
  }

  function startNew() {
    // An empty id marks a note that does not exist on the server yet.
    open({ id: '', title: '', body: '', createdAt: '', updatedAt: '' });
  }

  function startEdit(note: Note) {
    open(note);
  }

  /** Every change to the text goes through here, so it can be undone. */
  function change(next: string) {
    setPast((list) => [...list.slice(-99), body]);
    setFuture([]);
    setBody(next);
  }

  function undo() {
    if (!past.length) return;
    setFuture((list) => [body, ...list]);
    setBody(past[past.length - 1]);
    setPast((list) => list.slice(0, -1));
  }

  function redo() {
    if (!future.length) return;
    setPast((list) => [...list, body]);
    setBody(future[0]);
    setFuture((list) => list.slice(1));
  }

  /** Applies a toolbar edit and leaves the cursor where typing should go on. */
  function format(edit: (text: string, at: Selection) => { text: string; cursor: number }) {
    const result = edit(body, cursor.current);
    change(result.text);
    cursor.current = { start: result.cursor, end: result.cursor };
    setSelection(cursor.current);
    setWriting(true);
  }

  /** Saves the chosen file to Documents and names it in the note. */
  async function attach() {
    setError(null);
    try {
      const asset = await pickDocument();
      if (!asset) return;
      const tooBig = sizeLimitError(asset);
      const form = tooBig ? null : buildUploadForm(asset);
      if (!form) {
        setError(tooBig ?? 'Could not read the selected file.');
        return;
      }
      setAttaching(true);
      await documentsApi.upload(form);
      change(`${body}${body && !body.endsWith('\n') ? '\n' : ''}📎 ${asset.name} (in Documents)`);
    } catch (err) {
      setError(friendlyError(err, 'Could not attach that file.'));
    } finally {
      setAttaching(false);
    }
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
      const stored = joinCategory(body, category);
      if (isNew) await notesApi.create({ title: title.trim(), body: stored });
      else await notesApi.update(editing.id, { title: title.trim(), body: stored });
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

  const picks = useSelection({
    ids: visible.map((n) => n.id),
    remove: (id) => notesApi.remove(id),
    reload,
    onError: setError,
  });

  if (loading) return <Loading label="Loading notes…" />;

  function card(note: Note) {
    const { text, category: kind } = splitCategory(note.body);
    const bare = { ...note, body: text };
    const pinned = pinnedIds.has(note.id);
    // With no title the first line is the heading, so the preview starts after it.
    const preview = plainPreview(note.title.trim() ? text : text.trim().split('\n').slice(1).join('\n'));
    return (
      <View key={note.id} style={styles.noteCard}>
        <Pressable
          accessibilityRole="button"
          onPress={() => (picks.active ? picks.toggle(note.id) : startEdit(note))}
          onLongPress={() => picks.start(note.id)}
          style={styles.cardBody}
        >
          <Text style={[styles.rowTitle, styles.cardTitle]} numberOfLines={1}>
            {plainPreview(noteHeading(bare))}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {when(note.updatedAt)}
            {kind ? ` • ${kind}` : ''}
          </Text>
          {preview ? (
            <Text style={styles.cardPreview} numberOfLines={2}>
              {preview}
            </Text>
          ) : null}
          {kind ? (
            <View style={styles.chip}>
              <Text style={styles.chipText}>{kind}</Text>
            </View>
          ) : null}
        </Pressable>
        {picks.active ? (
          <Pressable onPress={() => picks.toggle(note.id)} style={styles.cardPin} accessibilityRole="checkbox">
            <SelectBox on={picks.has(note.id)} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pinned ? 'Unpin note' : 'Pin note'}
            hitSlop={10}
            onPress={() => togglePin(note.id)}
            style={styles.cardPin}
          >
            <MaterialCommunityIcons name={pinned ? 'pin' : 'pin-outline'} size={22} color={pinned ? colors.blue500 : colors.textMuted} />
          </Pressable>
        )}
      </View>
    );
  }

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
                <MaterialCommunityIcons name={pinnedIds.has(editing.id) ? 'pin' : 'pin-outline'} size={23} color={colors.blue500} />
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

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.metaRow}>
            <Text style={styles.editorMeta}>
              {isNew ? 'New note' : whenFull(editing.updatedAt)}
              {!isNew ? `  ·  ${charCount(title, body)}` : ''}
            </Text>
            {/* One tap moves to the next category, and round to none. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change category"
              onPress={() => setCategory(CATEGORIES[CATEGORIES.indexOf(category ?? '') + 1] ?? null)}
              style={styles.chip}
            >
              <Text style={styles.chipText}>{category ?? '+ Category'}</Text>
            </Pressable>
          </View>

          <TextInput
            style={styles.titleInput}
            value={title}
            onChangeText={setTitle}
            placeholder="Title"
            placeholderTextColor={colors.textMuted}
            maxLength={200}
          />
          {writing || !body ? (
            <TextInput
              style={styles.bodyInput}
              value={body}
              onChangeText={(next) => {
                setSelection(undefined);
                setWriting(true);
                change(next);
              }}
              selection={selection}
              onSelectionChange={(e) => {
                cursor.current = e.nativeEvent.selection;
              }}
              autoFocus={writing && !isNew}
              placeholder="Write your note…"
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
            />
          ) : (
            <NoteBody text={body} onPress={() => setWriting(true)} onTick={(line) => change(toggleCheck(body, line))} />
          )}

          {error ? <ErrorNote message={error} /> : null}
        </ScrollView>

        <View style={styles.toolbar}>
          <Tool icon="format-bold" label="Bold" onPress={() => format((t, at) => wrapSelection(t, at, '**'))} />
          <Tool icon="format-italic" label="Italic" onPress={() => format((t, at) => wrapSelection(t, at, '_'))} />
          <Tool icon="format-list-checks" label="Checklist" onPress={() => format((t, at) => toggleLinePrefix(t, at, '☐ '))} />
          <Tool icon="format-list-bulleted" label="Bullet list" onPress={() => format((t, at) => toggleLinePrefix(t, at, '• '))} />
          <Tool icon="paperclip" label="Attach a file" onPress={() => void attach()} off={attaching} />
          <View style={styles.toolDivider} />
          <Tool icon="redo" label="Redo" onPress={redo} off={!future.length} />
          <Tool icon="undo" label="Undo" onPress={undo} off={!past.length} />
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.root}>
      {picks.active ? <SelectionHeader selection={picks} /> : null}
      <ScrollView
        style={styles.root}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + 88 }]}
      >
        <View style={styles.listHead}>
          <Text style={styles.pageSubtitle}>{notes.length} {notes.length === 1 ? 'note' : 'notes'}</Text>
          <View style={styles.sync}>
            <MaterialCommunityIcons
              name={error ? 'cloud-off-outline' : 'cloud-check-outline'}
              size={17}
              color={colors.textMuted}
            />
            <Text style={styles.pageSubtitle}>{error ? 'Not synced' : 'Synced'}</Text>
          </View>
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
                    <View key={note.id} style={styles.gridCell}>
                      {card(note)}
                    </View>
                  ))}
                  {/* An odd note out keeps its half-width instead of stretching. */}
                  {pair.length === 1 ? <View style={styles.gridCell} /> : null}
                </View>
              )
            )}
          </View>
        ) : (
          <View style={styles.grid}>{visible.map((note) => card(note))}</View>
        )}

        {notes.length > 0 ? (
          <Text style={styles.footnote}>Notes are saved to your account and follow you across devices.</Text>
        ) : null}
      </ScrollView>

      {picks.active ? (
        <DeleteBar selection={picks} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New note"
          onPress={startNew}
          style={({ pressed }) => [styles.fab, { bottom: spacing.lg }, pressed && styles.fabPressed]}
        >
          <PlusIcon size={22} color={colors.blue500} />
        </Pressable>
      )}
    </View>
  );
}

function Tool({
  icon,
  label,
  onPress,
  off,
}: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  onPress: () => void;
  off?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      hitSlop={6}
      onPress={onPress}
      style={styles.tool}
    >
      <MaterialCommunityIcons name={icon} size={23} color={off ? '#B8C0D0' : '#44506A'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, paddingBottom: spacing.xl },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  sync: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pageSubtitle: { ...type.small, color: colors.textMuted },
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
  grid: { gap: spacing.md, marginBottom: spacing.md },
  gridRow: { flexDirection: 'row', gap: spacing.md },
  gridCell: { flex: 1, minWidth: 0 },
  noteCard: { flexGrow: 1, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: '#DCE2EE' },
  cardBody: { padding: spacing.lg, gap: 6 },
  cardTitle: { fontSize: 17, color: '#0F1A33', paddingRight: 34 },
  cardPin: { position: 'absolute', top: spacing.lg, right: spacing.lg },
  cardPreview: { ...type.small, color: '#3D4A63', lineHeight: 20, marginTop: 4 },
  chip: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#DCE2EE',
    backgroundColor: '#F6F8FC',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 4,
  },
  chipText: { fontSize: 12.5, color: '#3D4A63' },
  footnote: { ...type.small, color: colors.textMuted },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.md },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
    backgroundColor: '#F6F8FC',
    paddingVertical: spacing.sm,
  },
  tool: { padding: spacing.xs },
  toolDivider: { width: 1, height: 22, backgroundColor: '#D5DBE8' },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '700' },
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
  editorMeta: { ...type.small, color: colors.textMuted, flexShrink: 1 },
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
