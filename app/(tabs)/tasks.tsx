import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { ApiError } from '../../src/api/client';
import { useNavigation } from 'expo-router';
import { tasks as tasksApi } from '../../src/api/endpoints';
import type { Task, TaskPriority } from '../../src/api/types';
import {
  Button,
  Dialog,
  ErrorNote,
  Field,
  Loading,
  PlusIcon,
  SegmentedToggle,
  useFabBottomOffset,
} from '../../src/components/ui';
import { friendlyError } from '../../src/lib/errors';
import { parseLocalDateTime } from '../../src/lib/timeParse';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';

const PRIORITY_LABEL: Record<TaskPriority, string> = { low: 'Low', medium: 'Medium', high: 'High' };
const PRIORITY_COLOR: Record<TaskPriority, string> = {
  low: colors.textMuted,
  medium: colors.blue500,
  high: colors.danger,
};

function taskId(t: Task): string {
  return String(t._id ?? t.id ?? '');
}

/** "Tomorrow, 5:00 pm" style label, falling back to a plain date for anything further out. */
function dueLabel(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow = d.toDateString() === tomorrow.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today, ${time}`;
  if (isTomorrow) return `Tomorrow, ${time}`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + `, ${time}`;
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

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');

  // Replaces the plain "Tasks" title with an All/Active/Completed switch,
  // centred in the header the same way Assistant's Chat/Task history
  // toggle is.
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <SegmentedToggle
          options={[
            { value: 'all', label: 'All' },
            { value: 'active', label: 'Active' },
            { value: 'completed', label: 'Completed' },
          ]}
          value={statusFilter}
          onChange={setStatusFilter}
        />
      ),
    });
  }, [navigation, statusFilter]);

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

  useEffect(() => {
    void reload();
  }, [reload]);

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
        priority: newPriority,
        dueAtUtc,
        parentTaskId: newParentId,
      });
      await reload();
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
      await tasksApi.update(taskId(editing), patch);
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
    const matches = (t: Task) =>
      statusFilter === 'all'
        ? true
        : statusFilter === 'completed'
          ? t.status === 'completed'
          : t.status !== 'completed' && t.status !== 'cancelled';
    const top: Task[] = [];
    const byParent = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!matches(t)) continue;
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
  }, [tasks, statusFilter]);

  if (loading) return <Loading label="Loading your tasks…" />;

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { maxWidth: contentWidth, paddingBottom: fabBottomOffset + 96 }]}>
        <View style={styles.listHead}>
          <Text style={styles.pageSubtitle}>
            {topLevel.length} {topLevel.length === 1 ? 'task' : 'tasks'}
          </Text>
        </View>

        <ErrorNote message={error} />

        {/* An empty list shows nothing: no "No tasks yet" message. */}
        {topLevel.length === 0 ? null : (
          <View style={styles.list}>
            {topLevel.map((t) => {
              const id = taskId(t);
              const subtasks = subtasksByParent.get(id) ?? [];
              const busy = busyIds.has(id);
              const overdue = isOverdue(t);
              const due = dueLabel(t.dueAtUtc);
              return (
                <View key={id}>
                  <TaskRow
                    task={t}
                    busy={busy}
                    overdue={overdue}
                    dueText={due}
                    onToggle={() => void toggleComplete(t)}
                    onPress={() => startEdit(t)}
                  />
                  {subtasks.map((st) => {
                    const stId = taskId(st);
                    return (
                      <TaskRow
                        key={stId}
                        task={st}
                        busy={busyIds.has(stId)}
                        overdue={isOverdue(st)}
                        dueText={dueLabel(st.dueAtUtc)}
                        indented
                        onToggle={() => void toggleComplete(st)}
                        onPress={() => startEdit(st)}
                      />
                    );
                  })}
                  <Pressable onPress={() => openNew(id)} style={styles.addSubtaskRow}>
                    <Text style={styles.addSubtaskText}>+ Add subtask</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New task"
        onPress={() => openNew(null)}
        style={({ pressed }) => [styles.fab, { bottom: spacing.lg }, pressed && styles.fabPressed]}
      >
        <PlusIcon size={26} color={colors.blue500} />
      </Pressable>

      <Dialog
        visible={newOpen}
        onClose={closeNew}
        title={newParentId ? 'New subtask' : 'New task'}
        actions={
          <>
            <Button title="Cancel" variant="ghost" size="small" onPress={closeNew} />
            <Button title={submitting ? 'Adding…' : 'Add task'} size="small" onPress={() => void createTask()} disabled={submitting} />
          </>
        }
      >
        <Field label="Title" value={newTitle} onChangeText={setNewTitle} placeholder="Submit GST filing" autoFocus />
        <Field
          label="Due (optional)"
          value={newDueText}
          onChangeText={setNewDueText}
          placeholder="e.g. tomorrow 5pm, or leave blank"
        />
        <PriorityPicker value={newPriority} onChange={setNewPriority} />
        <ErrorNote message={formError} />
      </Dialog>

      <Dialog
        visible={!!editing}
        onClose={cancelEdit}
        title="Edit task"
        actions={
          <>
            <Pressable onPress={() => editing && void removeTask(editing)} style={styles.deleteAction} disabled={submitting}>
              <Text style={styles.deleteActionText}>{submitting ? 'Deleting…' : 'Delete'}</Text>
            </Pressable>
            <Button title="Cancel" variant="ghost" size="small" onPress={cancelEdit} />
            <Button title={submitting ? 'Saving…' : 'Save'} size="small" onPress={() => void saveEdit()} disabled={submitting} />
          </>
        }
      >
        <Field label="Title" value={editTitle} onChangeText={setEditTitle} />
        <PriorityPicker value={editPriority} onChange={setEditPriority} />
        <ErrorNote message={formError} />
      </Dialog>
    </View>
  );
}

function PriorityPicker({ value, onChange }: { value: TaskPriority; onChange: (p: TaskPriority) => void }) {
  return (
    <View style={styles.priorityRow}>
      {(['low', 'medium', 'high'] as TaskPriority[]).map((p) => {
        const active = value === p;
        return (
          <Pressable
            key={p}
            onPress={() => onChange(p)}
            style={[styles.priorityChip, active && { backgroundColor: PRIORITY_COLOR[p] }]}
          >
            <Text style={[styles.priorityChipText, active && styles.priorityChipTextActive]}>{PRIORITY_LABEL[p]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TaskRow({
  task,
  busy,
  overdue,
  dueText,
  indented,
  onToggle,
  onPress,
}: {
  task: Task;
  busy: boolean;
  overdue: boolean;
  dueText: string | null;
  indented?: boolean;
  onToggle: () => void;
  onPress: () => void;
}) {
  const done = task.status === 'completed';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, indented && styles.rowIndented, pressed && styles.rowPressed]}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        onPress={onToggle}
        disabled={busy}
        hitSlop={8}
        style={[styles.checkbox, done && styles.checkboxDone]}
      >
        {done ? <Text style={styles.checkboxMark}>✓</Text> : null}
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, done && styles.rowTitleDone]} numberOfLines={2}>
          {task.title}
        </Text>
        {dueText || task.priority !== 'medium' ? (
          <View style={styles.rowMetaRow}>
            {dueText ? (
              <Text style={[styles.rowMeta, overdue && styles.rowMetaOverdue]}>{overdue ? `Overdue — ${dueText}` : dueText}</Text>
            ) : null}
            {task.priority !== 'medium' ? (
              <Text style={[styles.priorityDot, { color: PRIORITY_COLOR[task.priority] }]}>
                {dueText ? ' · ' : ''}
                {PRIORITY_LABEL[task.priority]}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, alignSelf: 'center', width: '100%' },
  listHead: { marginBottom: spacing.md },
  pageSubtitle: { ...type.small, color: colors.textMuted, marginTop: 2 },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, ...edge, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  rowIndented: { paddingLeft: spacing.xl + spacing.lg, backgroundColor: colors.surfaceAlt },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxDone: { backgroundColor: colors.blue500, borderColor: colors.blue500 },
  checkboxMark: { color: colors.textOnDark, fontSize: 14, fontWeight: '700' },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  rowTitleDone: { color: colors.textMuted, textDecorationLine: 'line-through' },
  rowMetaRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
  rowMeta: { ...type.small, color: colors.textMuted },
  rowMetaOverdue: { color: colors.danger, fontWeight: '600' },
  priorityDot: { ...type.small, fontWeight: '600' },
  addSubtaskRow: { paddingVertical: spacing.sm, paddingHorizontal: spacing.xl + spacing.lg, backgroundColor: colors.surfaceAlt },
  addSubtaskText: { ...type.small, color: colors.blue500, fontWeight: '600' },
  priorityRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs, marginBottom: spacing.sm },
  priorityChip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  priorityChipText: { ...type.small, color: colors.text, fontWeight: '600' },
  priorityChipTextActive: { color: colors.textOnDark },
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
