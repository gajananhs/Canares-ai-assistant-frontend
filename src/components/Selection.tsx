/** Long-press multi-select and delete, the same as on the Reminders tab. */
import { buzz } from '../lib/buzz';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { friendlyError } from '../lib/errors';
import { colors, spacing, type } from '../theme';
import { Text } from './Text';

/**
 * `remove` deletes one item and `reload` reads the list again. Whatever could
 * not be deleted stays selected.
 */
export function useSelection({
  ids,
  remove,
  reload,
  onError,
}: {
  /** The items on screen: what "Select all" picks. */
  ids: string[];
  remove: (id: string) => Promise<unknown>;
  reload: () => unknown;
  onError: (message: string) => void;
}) {
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function deleteSelected() {
    const chosen = [...(picked ?? [])];
    if (!chosen.length) return;
    setDeleting(true);
    const results = await Promise.allSettled(chosen.map((id) => remove(id)));
    await reload();
    const failed = chosen.filter((_, i) => results[i].status === 'rejected');
    const first = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (first) onError(friendlyError(first.reason, 'Could not delete some of them.'));
    setPicked(failed.length ? new Set(failed) : null);
    setDeleting(false);
  }

  return {
    active: picked !== null,
    count: picked?.size ?? 0,
    deleting,
    has: (id: string) => picked?.has(id) === true,
    start: (id: string) => {
      if (picked === null) buzz();
      setPicked((now) => now ?? new Set([id]));
    },
    toggle: (id: string) =>
      setPicked((now) => {
        const next = new Set(now);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    selectAll: () => setPicked(new Set(ids)),
    cancel: () => setPicked(null),
    deleteSelected,
  };
}

export type Selection = ReturnType<typeof useSelection>;

export function SelectionHeader({ selection }: { selection: Selection }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <Pressable accessibilityRole="button" onPress={selection.cancel} hitSlop={8}>
          <Text style={styles.action}>Cancel</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={selection.selectAll} hitSlop={8}>
          <Text style={styles.action}>Select all</Text>
        </Pressable>
      </View>
      <Text style={styles.count}>{selection.count} selected</Text>
    </View>
  );
}

export function DeleteBar({ selection }: { selection: Selection }) {
  const off = selection.count === 0 || selection.deleting;
  const color = selection.count === 0 ? colors.textMuted : colors.danger;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Delete selected"
      disabled={off}
      onPress={() => void selection.deleteSelected()}
      style={[styles.bar, off && styles.barOff]}
    >
      <Feather name="trash-2" size={21} color={color} />
      <Text style={[styles.barLabel, { color }]}>{selection.deleting ? 'Deleting…' : 'Delete'}</Text>
    </Pressable>
  );
}

export function SelectBox({ on }: { on: boolean }) {
  return (
    <View style={[styles.box, on && styles.boxOn]}>
      {on ? <Feather name="check" size={16} color={colors.textOnDark} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: colors.page,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  action: { ...type.body, fontSize: 16, fontWeight: '600', color: colors.danger },
  count: { ...type.h2, fontSize: 24, fontWeight: '700', color: colors.text, marginTop: spacing.md },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  barOff: { opacity: 0.6 },
  barLabel: { ...type.body, fontSize: 15, fontWeight: '600' },
  box: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.danger, borderColor: colors.danger },
});
