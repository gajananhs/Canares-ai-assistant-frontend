/** Task history: every conversation as one row. Opening it shows the whole chat. */
import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { agent as agentApi } from '../api/endpoints';
import { entityId, type AgentThread } from '../api/types';
import { useApi } from '../lib/useApi';
import { friendlyError } from '../lib/errors';
import { useContentWidth } from '../lib/useBreakpoint';
import { colors, spacing, type } from '../theme';
import { DeleteBar, SelectBox, SelectionHeader, useSelection } from './Selection';
import { Text, TextInput } from './Text';
import { Empty, ErrorNote, Loading } from './ui';

/** How many conversations show before "View all". */
const FIRST = 15;

export function RecentChats({
  currentId,
  onOpen,
  onDeleted,
}: {
  currentId: string | null;
  onOpen: (threadId: string) => Promise<void>;
  onDeleted: (threadId: string) => void;
}) {
  const data = useApi(() => agentApi.listThreads(), []);
  const contentWidth = useContentWidth();
  const [query, setQuery] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const words = (query ?? '').trim().toLowerCase();
  const found = (data.data ?? []).filter((t) => t.title.toLowerCase().includes(words));
  const shown = all || words ? found : found.slice(0, FIRST);
  const reload = () => data.reload({ silent: true });

  async function remove(id: string) {
    await agentApi.removeThread(id);
    onDeleted(id);
  }
  const picks = useSelection({ ids: shown.map(entityId), remove, reload, onError: setError });

  /** Runs one change from the row menu and reads the list again. */
  async function change(work: () => Promise<unknown>) {
    setMenu(null);
    setRenaming(null);
    setError(null);
    try {
      await work();
      await reload();
    } catch (err) {
      setError(friendlyError(err, 'Could not change that conversation.'));
    }
  }

  function saveName() {
    if (!renaming) return;
    const { id, title } = renaming;
    if (!title.trim()) return setRenaming(null);
    void change(() => agentApi.renameThread(id, title.trim()));
  }

  function row(thread: AgentThread) {
    const id = entityId(thread);
    if (renaming?.id === id) {
      return (
        <View key={id} style={[styles.row, styles.rowOn]}>
          <TextInput
            autoFocus
            value={renaming.title}
            onChangeText={(title) => setRenaming({ id, title })}
            onSubmitEditing={saveName}
            style={styles.rename}
          />
          <Pressable accessibilityRole="button" onPress={saveName} hitSlop={8}>
            <Text style={styles.link}>Save</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View key={id}>
        <Pressable
          accessibilityRole="button"
          onPress={() => (picks.active ? picks.toggle(id) : void onOpen(id))}
          onLongPress={() => picks.start(id)}
          style={({ pressed }) => [styles.row, (pressed || id === currentId) && styles.rowOn]}
        >
          {picks.active ? <SelectBox on={picks.has(id)} /> : null}
          <Text style={styles.title} numberOfLines={1}>
            {thread.title}
          </Text>
          {picks.active ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Options for ${thread.title}`}
              onPress={() => setMenu(menu === id ? null : id)}
              hitSlop={10}
            >
              <Feather name="more-horizontal" size={20} color={colors.textMuted} />
            </Pressable>
          )}
        </Pressable>
        {menu === id && !picks.active ? (
          <View style={styles.menu}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMenu(null);
                setRenaming({ id, title: thread.title });
              }}
              hitSlop={8}
            >
              <Text style={styles.link}>Rename</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void change(() => remove(id))} hitSlop={8}>
              <Text style={[styles.link, styles.danger]}>Delete</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  }

  if (data.loading) return <Loading label="Loading your conversations…" />;

  return (
    <View style={styles.root}>
      {picks.active ? <SelectionHeader selection={picks} /> : null}
      <ScrollView
        contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}
        refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={reload} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.heading}>
          <Text style={styles.headingText}>Recents</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search conversations"
            onPress={() => setQuery(query === null ? '' : null)}
            hitSlop={10}
          >
            <Feather name="filter" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
        {query === null ? null : (
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search conversations"
            placeholderTextColor={colors.textMuted}
            style={styles.search}
          />
        )}
        <ErrorNote message={error ?? data.error} />
        {shown.map(row)}
        {!shown.length && !data.error ? (
          <Empty title={words ? 'No matching conversations' : 'No conversations yet'} />
        ) : null}
        {shown.length < found.length ? (
          <Pressable accessibilityRole="button" onPress={() => setAll(true)} style={styles.row}>
            <Text style={styles.viewAll}>View all</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {picks.active ? <DeleteBar selection={picks} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { width: '100%', alignSelf: 'center', padding: spacing.md },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  headingText: { ...type.body, color: colors.textMuted },
  search: { ...type.body, color: colors.text, padding: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: 12,
  },
  rowOn: { backgroundColor: 'rgba(120,120,128,0.14)' },
  title: { ...type.body, color: colors.text, flex: 1 },
  rename: { ...type.body, color: colors.text, flex: 1, padding: 0 },
  menu: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  link: { ...type.body, color: colors.blue500, fontWeight: '600' },
  danger: { color: colors.danger },
  viewAll: { ...type.body, color: colors.textMuted },
});
