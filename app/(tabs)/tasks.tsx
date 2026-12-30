import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { ApiError } from '../../src/api/client';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { useAuth } from '../../src/auth/AuthContext';
import { tasks as tasksApi } from '../../src/api/endpoints';
import type { Task, TaskPriority, TaskStatus } from '../../src/api/types';
import {
  ErrorNote,
  Loading,
  PlusIcon,
  useFabBottomOffset,
} from '../../src/components/ui';
import { DeleteBar, SelectBox, SelectionHeader, useSelection } from '../../src/components/Selection';
import { Chips, FieldBox, FormCard } from '../../src/components/FormCard';
import { friendlyError } from '../../src/lib/errors';
import { parseLocalDateTime } from '../../src/lib/timeParse';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, shadow, spacing, type } from '../../src/theme';

const INK = '#16181D';
const MUTED = '#6B6F7B';
const LINE = '#E6E5E1';
const ACCENT = '#8F94E8';
const PAPER = '#FAF9F6';

const PRIORITY: Record<TaskPriority, { label: string; bg: string; fg: string }> = {
  high: { label: 'High', bg: '#FADCDC', fg: '#A83238' },
  medium: { label: 'Medium', bg: '#D8E9FA', fg: '#1F5A94' },
  low: { label: 'Low', bg: '#DAF0E0', fg: '#1F6B3A' },
};

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: 'open', label: 'To do' },
  { status: 'in_progress', label: 'In progress' },
  { status: 'review', label: 'Review' },
  { status: 'completed', label: 'Done' },
];

type View_ = 'board' | 'list' | 'timeline';

const VIEWS: { value: View_; label: string; icon: React.ComponentProps<typeof Feather>['name'] }[] = [
  { value: 'board', label: 'Board', icon: 'columns' },
  { value: 'list', label: 'List', icon: 'list' },
  { value: 'timeline', label: 'Timeline', icon: 'git-commit' },
];

function taskId(t: Task): string {
  return String(t._id ?? t.id ?? '');
}

/** "15 Oct", or "Today" / "Tomorrow". */
function dueLabel(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function isOverdue(t: Task): boolean {
  if (!t.dueAtUtc || t.status === 'completed' || t.status === 'cancelled') return false;
  return new Date(t.dueAtUtc).getTime() < Date.now();
}

export default function Tasks() {
  const contentWidth = useContentWidth();
  const fabBottomOffset = useFabBottomOffset();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  const [newOpen, setNewOpen] = useState(false);
  const [newParentId, setNewParentId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newDueText, setNewDueText] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editing, setEditing] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDueText, setEditDueText] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('medium');
  const [editStatus, setEditStatus] = useState<TaskStatus>('open');
  const [editNotes, setEditNotes] = useState('');
  const [newNotes, setNewNotes] = useState('');

  const [view, setView] = useState<View_>('board');
  const [column, setColumn] = useState<TaskStatus>('open');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const { user } = useAuth();
  const router = useRouter();
  const firstName = (user?.name ?? '').trim().split(/\s+/)[0] || 'My';
  const initial = firstName.charAt(0).toUpperCase();

  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: undefined,
      headerLeft: () => (
        <View style={styles.who}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <Text style={styles.whoText} numberOfLines={1}>
            {firstName} • Tasks
          </Text>
        </View>
      ),
      headerRight: () => (
        <View style={styles.headIcons}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search tasks"
            hitSlop={8}
            onPress={() => {
              setSearchOpen((open) => !open);
              setQuery('');
            }}
            style={styles.headIcon}
          >
            <Feather name={searchOpen ? 'x' : 'search'} size={21} color={INK} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            hitSlop={8}
            onPress={() => router.push('/settings/notifications')}
            style={styles.headIcon}
          >
            <Feather name="bell" size={21} color={INK} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, router, firstName, initial, searchOpen]);

  const reload = useCallback(async () => {
    try {
      const rows = await tasksApi.list();
      setTasks(rows);
      setError(null);
    } catch (err) {
      setError(friendlyError(err, 'Could not load your tasks.'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Read again each time the tab is opened, so what the assistant changed shows.
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  function withBusy(id: string, fn: () => Promise<void>) {
    setBusyIds((prev) => new Set(prev).add(id));
    return fn().finally(() =>
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      })
    );
  }

  async function toggleComplete(t: Task) {
    const id = taskId(t);
    await withBusy(id, async () => {
      try {
        if (t.status === 'completed') {
          await tasksApi.update(id, { status: 'open' });
        } else {
          await tasksApi.complete(id);
        }
        await reload();
      } catch (err) {
        setError(friendlyError(err, 'Could not update that task.'));
      }
    });
  }

  function openNew(parentId: string | null = null) {
    setNewParentId(parentId);
    setNewTitle('');
    setNewNotes('');
    setNewDueText('');
    setNewPriority('medium');
    setFormError(null);
    setNewOpen(true);
  }

  function closeNew() {
    setNewOpen(false);
  }

  async function createTask() {
    const title = newTitle.trim();
    if (!title) {
      setFormError('Give the task a title.');
      return;
    }
    let dueAtUtc: string | null = null;
    if (newDueText.trim()) {
      const parsed = parseLocalDateTime(newDueText.trim());
      if (!parsed) {
        setFormError(`Couldn't understand "${newDueText.trim()}" as a date/time.`);
        return;
      }
      dueAtUtc = parsed.date.toISOString();
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await tasksApi.create({
        title,
        description: newNotes.trim(),
        priority: newPriority,
        dueAtUtc,
        parentTaskId: newParentId,
      });
      await reload();
      // A new task starts under "To do", so show that column.
      if (!newParentId) setColumn('open');
      closeNew();
    } catch (err) {
      setFormError(friendlyError(err, 'Could not create the task.'));
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(t: Task) {
    setEditing(t);
    setEditTitle(t.title);
    setEditDueText(t.dueAtUtc ? dueLabel(t.dueAtUtc) ?? '' : '');
    setEditPriority(t.priority);
    setEditStatus(t.status);
    setEditNotes(t.description ?? '');
    setFormError(null);
  }

  function cancelEdit() {
    setEditing(null);
  }

  async function saveEdit() {
    if (!editing) return;
    const title = editTitle.trim();
    if (!title) {
      setFormError('Give the task a title.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const patch: Partial<Task> = {};
      if (title !== editing.title) patch.title = title;
      if (editPriority !== editing.priority) patch.priority = editPriority;
      if (editNotes.trim() !== (editing.description ?? '')) patch.description = editNotes.trim();
      const moved = editStatus !== editing.status;
      // Finishing goes through its own call, which also records when.
      if (moved && editStatus !== 'completed') patch.status = editStatus;
      if (Object.keys(patch).length) await tasksApi.update(taskId(editing), patch);
      if (moved && editStatus === 'completed') await tasksApi.complete(taskId(editing));
      await reload();
      setEditing(null);
    } catch (err) {
      setFormError(friendlyError(err, 'Could not save the task.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function removeTask(t: Task) {
    const id = taskId(t);
    setSubmitting(true);
    try {
      await tasksApi.remove(id);
      await reload();
      setEditing(null);
    } catch (err) {
      setFormError(friendlyError(err, 'Could not delete the task.'));
    } finally {
      setSubmitting(false);
    }
  }

  const { topLevel, subtasksByParent } = useMemo(() => {
    const top: Task[] = [];
    const byParent = new Map<string, Task[]>();
    for (const t of tasks) {
      if (t.status === 'cancelled') continue;
      const parentId = t.parentTaskId ? String(t.parentTaskId) : null;
      if (!parentId) {
        top.push(t);
      } else {
        const list = byParent.get(parentId) ?? [];
        list.push(t);
        byParent.set(parentId, list);
      }
    }
    return { topLevel: top, subtasksByParent: byParent };
  }, [tasks]);

  const shown = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    if (!wanted) return topLevel;
    return topLevel.filter((t) => `${t.title} ${t.description ?? ''}`.toLowerCase().includes(wanted));
  }, [topLevel, query]);

  const countIn = (status: TaskStatus) => shown.filter((t) => t.status === status).length;
  const inProgress = topLevel.filter((t) => t.status === 'in_progress').length;

  /** Unfinished tasks by when they are due: late first, undated last. */
  const timeline = useMemo(() => {
    const groups = new Map<string, Task[]>();
    const dated = shown
      .filter((t) => t.status !== 'completed')
      .sort((a, b) => (a.dueAtUtc ? Date.parse(a.dueAtUtc) : Infinity) - (b.dueAtUtc ? Date.parse(b.dueAtUtc) : Infinity));
    for (const t of dated) {
      const name = isOverdue(t) ? 'Overdue' : dueLabel(t.dueAtUtc) ?? 'No date';
      groups.set(name, [...(groups.get(name) ?? []), t]);
    }
    return [...groups];
  }, [shown]);

  const onScreen =
    view === 'board'
      ? shown.filter((t) => t.status === column)
      : view === 'list'
        ? shown
        : timeline.flatMap(([, rows]) => rows);
  const selection = useSelection({
    ids: onScreen.map(taskId),
    remove: (id) => tasksApi.remove(id),
    reload,
    onError: setError,
  });
  const press = (t: Task) => (selection.active ? selection.toggle(taskId(t)) : startEdit(t));

  if (loading) return <Loading label="Loading your tasks…" />;

  const card = (t: Task) => (
    <TaskCard
      key={taskId(t)}
      task={t}
      subtasks={subtasksByParent.get(taskId(t)) ?? []}
      initial={initial}
      onPress={() => press(t)}
      onLongPress={() => selection.start(taskId(t))}
      selected={selection.active ? selection.has(taskId(t)) : undefined}
    />
  );
  const editingSubtasks = editing ? subtasksByParent.get(taskId(editing)) ?? [] : [];
  const boardTasks = shown.filter((t) => t.status === column);

  return (
    <View style={styles.root}>
      {selection.active ? <SelectionHeader selection={selection} /> : null}
      <ScrollView
        contentContainerStyle={[styles.content, { maxWidth: contentWidth, paddingBottom: fabBottomOffset + 96 }]}
        keyboardShouldPersistTaps="handled"
      >
        {searchOpen ? (
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search tasks"
            placeholderTextColor={MUTED}
            style={styles.search}
          />
        ) : null}

        <Text style={styles.heading}>My Tasks</Text>
        <Text style={styles.sub}>
          {inProgress} {inProgress === 1 ? 'task' : 'tasks'} in progress
        </Text>

        <View style={styles.views}>
          {VIEWS.map((v) => {
            const on = view === v.value;
            return (
              <Pressable
                key={v.value}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  selection.cancel();
                  setView(v.value);
                }}
                style={[styles.viewTab, on && styles.viewTabOn]}
              >
                <Feather name={v.icon} size={17} color={on ? INK : MUTED} />
                <Text style={[styles.viewText, on && styles.viewTextOn]}>{v.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <ErrorNote message={error} />

        {view === 'board' ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.columns}>
              {COLUMNS.map((c) => {
                const on = column === c.status;
                return (
                  <Pressable
                    key={c.status}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      selection.cancel();
                      setColumn(c.status);
                    }}
                    style={[styles.column, on && styles.columnOn]}
                  >
                    {on ? <View style={styles.columnDot} /> : null}
                    <Text style={[styles.columnText, on && styles.columnTextOn]}>
                      {c.label} • {countIn(c.status)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.cards}>{boardTasks.map(card)}</View>
          </>
        ) : null}

        {view === 'list' && shown.length > 0 ? (
          <View style={styles.list}>
            {shown.map((t) => {
              const done = t.status === 'completed';
              const due = dueLabel(t.dueAtUtc);
              return (
                <Pressable
                  key={taskId(t)}
                  onPress={() => press(t)}
                  onLongPress={() => selection.start(taskId(t))}
                  style={styles.row}
                >
                  {selection.active ? (
                    <SelectBox on={selection.has(taskId(t))} />
                  ) : (
                    <Tick done={done} busy={busyIds.has(taskId(t))} onPress={() => void toggleComplete(t)} />
                  )}
                  <Text style={[styles.rowTitle, done && styles.rowTitleDone]} numberOfLines={1}>
                    {t.title}
                  </Text>
                  {due ? <Text style={[styles.rowDue, isOverdue(t) && styles.late]}>{due}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {view === 'timeline'
          ? timeline.map(([name, rows]) => (
              <View key={name} style={styles.group}>
                <Text style={[styles.groupName, name === 'Overdue' && styles.late]}>{name}</Text>
                {rows.map(card)}
              </View>
            ))
          : null}
      </ScrollView>

      {selection.active ? (
        <DeleteBar selection={selection} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New task"
          onPress={() => openNew(null)}
          style={({ pressed }) => [styles.fab, { bottom: spacing.lg }, pressed && styles.fabPressed]}
        >
          <PlusIcon size={22} color={colors.blue500} />
        </Pressable>
      )}

      <FormCard
        visible={newOpen}
        icon="check-square"
        title={newParentId ? 'New subtask' : 'New task'}
        subtitle="Say it or type it"
        onClose={closeNew}
        onSubmit={() => void createTask()}
        submitLabel={submitting ? 'Adding…' : 'Add task'}
        submitIcon="plus"
        disabled={submitting || !newTitle.trim()}
        error={formError}
      >
        <FieldBox label="Title" voice value={newTitle} onChangeText={setNewTitle} placeholder="Submit GST filing" autoFocus />
        <FieldBox label="Notes (optional)" value={newNotes} onChangeText={setNewNotes} placeholder="Integrate Google and GitHub" />
        <FieldBox label="Due (optional)" value={newDueText} onChangeText={setNewDueText} placeholder="e.g. tomorrow 5pm, or leave blank" />
        <PriorityPicker value={newPriority} onChange={setNewPriority} />
      </FormCard>

      <FormCard
        visible={!!editing}
        icon="edit-2"
        title="Edit task"
        subtitle="Change its details or move it"
        onClose={cancelEdit}
        onSubmit={() => void saveEdit()}
        submitLabel={submitting ? 'Saving…' : 'Save'}
        submitIcon="check"
        disabled={submitting || !editTitle.trim()}
        error={formError}
        footer={
          <Pressable onPress={() => editing && void removeTask(editing)} style={styles.deleteAction} disabled={submitting}>
            <Text style={styles.deleteActionText}>{submitting ? 'Deleting…' : 'Delete'}</Text>
          </Pressable>
        }
      >
        <FieldBox label="Title" voice value={editTitle} onChangeText={setEditTitle} />
        <FieldBox label="Notes" value={editNotes} onChangeText={setEditNotes} placeholder="Optional" />
        <Chips
          items={COLUMNS.map((c) => c.label)}
          selected={COLUMNS.find((c) => c.status === editStatus)?.label ?? ''}
          onPick={(label) => setEditStatus(COLUMNS.find((c) => c.label === label)!.status)}
        />
        <PriorityPicker value={editPriority} onChange={setEditPriority} />
        {editingSubtasks.map((st) => (
          <View key={taskId(st)} style={styles.subRow}>
            <Tick done={st.status === 'completed'} busy={busyIds.has(taskId(st))} onPress={() => void toggleComplete(st)} />
            <Text style={[styles.rowTitle, st.status === 'completed' && styles.rowTitleDone]}>{st.title}</Text>
          </View>
        ))}
        {editing && !editing.parentTaskId ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const parent = taskId(editing);
              setEditing(null);
              openNew(parent);
            }}
          >
            <Text style={styles.addSubtask}>+ Add subtask</Text>
          </Pressable>
        ) : null}
      </FormCard>
    </View>
  );
}

function PriorityPicker({ value, onChange }: { value: TaskPriority; onChange: (p: TaskPriority) => void }) {
  const name = (p: string) => p[0].toUpperCase() + p.slice(1);
  return (
    <Chips
      items={['Low', 'Medium', 'High']}
      selected={name(value)}
      onPick={(label) => onChange(label.toLowerCase() as TaskPriority)}
    />
  );
}

function Tick({ done, busy, onPress }: { done: boolean; busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      onPress={onPress}
      disabled={busy}
      hitSlop={8}
      style={[styles.tick, done && styles.tickDone]}
    >
      {done ? <Feather name="check" size={14} color="#FFFFFF" /> : null}
    </Pressable>
  );
}

function TaskCard({
  task,
  subtasks,
  initial,
  onPress,
  onLongPress,
  selected,
}: {
  task: Task;
  subtasks: Task[];
  initial: string;
  onPress: () => void;
  onLongPress: () => void;
  /** Set only while picking cards to delete. */
  selected?: boolean;
}) {
  const priority = PRIORITY[task.priority];
  const finished = subtasks.filter((s) => s.status === 'completed').length;
  const due = dueLabel(task.dueAtUtc);
  const late = isOverdue(task);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.between}>
        {selected === undefined ? null : <SelectBox on={selected} />}
        <Text style={styles.number}>#TSK-{taskId(task).slice(-4).toUpperCase()}</Text>
        <View style={[styles.pill, { backgroundColor: priority.bg }]}>
          <Text style={[styles.pillText, { color: priority.fg }]}>{priority.label}</Text>
        </View>
      </View>
      <Text style={styles.title}>{task.title}</Text>
      {task.description ? (
        <Text style={styles.notes} numberOfLines={2}>
          {task.description}
        </Text>
      ) : null}
      {subtasks.length ? (
        <>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${(finished / subtasks.length) * 100}%` }]} />
          </View>
          <View style={styles.meta}>
            <Feather name="check-square" size={15} color={MUTED} />
            <Text style={styles.metaText}>
              {finished} of {subtasks.length} subtasks
            </Text>
          </View>
        </>
      ) : null}
      <View style={styles.foot}>
        <View style={styles.meta}>
          <Feather name="calendar" size={16} color={late ? '#A83238' : MUTED} />
          <Text style={[styles.metaText, late && styles.late]}>{due ?? 'No date'}</Text>
          {late ? (
            <View style={[styles.tag, { backgroundColor: '#FADCDC' }]}>
              <Text style={[styles.tagText, styles.late]}>Overdue</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.smallAvatar}>
          <Text style={styles.smallAvatarText}>{initial}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER, borderTopWidth: 1, borderTopColor: LINE },
  content: { padding: spacing.lg, alignSelf: 'center', width: '100%' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 240 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  whoText: { fontSize: 17, fontWeight: '500', color: INK, flexShrink: 1 },
  headIcons: { flexDirection: 'row', gap: 4 },
  headIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  search: {
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: INK,
    marginBottom: 14,
  },
  heading: { fontSize: 22, fontWeight: '700', color: INK },
  sub: { fontSize: 15, color: MUTED, marginTop: 2 },
  views: { flexDirection: 'row', gap: 24, marginTop: 18, borderBottomWidth: 1, borderBottomColor: LINE },
  viewTab: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  viewTabOn: { borderBottomColor: '#8C8F99' },
  viewText: { fontSize: 15, color: MUTED },
  viewTextOn: { color: INK, fontWeight: '500' },
  columns: { gap: 10, paddingVertical: 16 },
  column: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  columnOn: { backgroundColor: '#E9EAF1', borderColor: '#E9EAF1' },
  columnDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: ACCENT },
  columnText: { fontSize: 14, color: MUTED },
  columnTextOn: { color: INK },
  cards: { gap: 14 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 14, padding: 16, gap: 9, ...shadow.tiny },
  cardPressed: { backgroundColor: '#F4F3F0' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  number: { fontSize: 12.5, color: MUTED },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 12.5 },
  title: { fontSize: 17, fontWeight: '500', color: INK },
  notes: { fontSize: 14.5, color: MUTED },
  track: { height: 5, borderRadius: 3, backgroundColor: '#ECECEF', overflow: 'hidden', marginTop: 6 },
  fill: { height: 5, borderRadius: 3, backgroundColor: ACCENT },
  foot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: LINE,
    paddingTop: 12,
    marginTop: 3,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  metaText: { fontSize: 14, color: MUTED },
  tag: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginLeft: 6 },
  tagText: { fontSize: 12.5 },
  late: { color: '#A83238' },
  smallAvatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  smallAvatarText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  list: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 14, marginTop: 16, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: LINE },
  rowTitle: { flex: 1, fontSize: 15, color: INK },
  rowTitleDone: { color: MUTED, textDecorationLine: 'line-through' },
  rowDue: { fontSize: 13, color: MUTED },
  tick: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#C9C9D1', alignItems: 'center', justifyContent: 'center' },
  tickDone: { backgroundColor: ACCENT, borderColor: ACCENT },
  group: { gap: 12, marginTop: 16 },
  groupName: { fontSize: 14, fontWeight: '600', color: MUTED },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  addSubtask: { fontSize: 14, fontWeight: '600', color: colors.blue500 },
  deleteAction: { marginRight: 'auto', paddingVertical: spacing.xs, paddingHorizontal: spacing.xs },
  deleteActionText: { ...type.body, color: colors.danger, fontWeight: '600' },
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
