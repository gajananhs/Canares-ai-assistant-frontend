import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { EventsIcon, H1, IconTile, NotesIcon, SidebarSectionLabel, WhatsAppIcon } from '../../src/components/ui';
import { colors, radius, spacing, type } from '../../src/theme';
import { NAV_GROUPS } from './_layout';

// Assistant/Calls/Reminders/Documents are already pinned to the bottom bar
// (see _layout.tsx); listing them again here would just be noise. Notes and
// Settings also have their own header-icon shortcuts, but stay listed below
// too — this screen is meant to be the one complete, reliable directory, so
// a section a person half-remembers is always findable here even if they
// never noticed the smaller icons.
const PRIMARY_TAB_NAMES = new Set(['index', 'calls', 'reminders', 'documents']);

/**
 * Android app's "More" tab: everything from the classified navigation that
 * doesn't fit the five-item bottom bar, grouped exactly the way the desktop
 * sidebar groups it (NAV_GROUPS, from _layout.tsx) so the two don't drift
 * into two different ideas of how the app is organized.
 */
export default function More() {
  const router = useRouter();
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !PRIMARY_TAB_NAMES.has(item.name)),
  })).filter((group) => group.items.length > 0);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <H1>More</H1>
      {groups.map((group) => (
        <View key={group.label}>
          <SidebarSectionLabel>{group.label}</SidebarSectionLabel>
          {group.items.map((item) => (
            <Pressable
              key={item.name}
              accessibilityRole="button"
              onPress={() => router.push(item.path as never)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <IconTile
                icon={
                  item.glyph === '✆' ? (
                    <WhatsAppIcon size={17} color={colors.text} />
                  ) : item.glyph === '✎' ? (
                    <NotesIcon size={17} color={colors.text} />
                  ) : item.glyph === '▦' ? (
                    <EventsIcon size={17} color={colors.text} />
                  ) : (
                    item.glyph
                  )
                }
              />
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, paddingBottom: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600', flex: 1 },
  chevron: { ...type.h2, color: colors.textMuted },
});
