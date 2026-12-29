import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';

const INK = '#1C2333';

/** **bold** and _italic_ inside one line. */
function inline(line: string) {
  return line.split(/(\*\*[^*]+\*\*|\b_[^_]+_\b)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) {
      return (
        <Text key={i} style={styles.bold}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    if (/^_[^_]+_$/.test(part)) {
      return (
        <Text key={i} style={styles.italic}>
          {part.slice(1, -1)}
        </Text>
      );
    }
    return part;
  });
}

/** A saved note as it reads: headings, lists and ticks instead of markers. */
export function NoteBody({ text, onPress, onTick }: { text: string; onPress: () => void; onTick: (line: number) => void }) {
  return (
    <Pressable accessibilityLabel="Edit note text" onPress={onPress} style={styles.body}>
      {text.split('\n').map((line, i) => {
        const heading = line.match(/^#{1,2} (.*)$/);
        if (heading) {
          return (
            <Text key={i} style={styles.heading}>
              {inline(heading[1])}
            </Text>
          );
        }
        const item = line.match(/^(•|☐|☑) (.*)$/);
        if (item) {
          const [, mark, rest] = item;
          return (
            <View key={i} style={styles.item}>
              {mark === '•' ? (
                <Text style={styles.line}>•</Text>
              ) : (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: mark === '☑' }}
                  hitSlop={8}
                  onPress={() => onTick(i)}
                >
                  <Text style={styles.line}>{mark}</Text>
                </Pressable>
              )}
              <Text style={[styles.line, styles.itemText, mark === '☑' && styles.done]}>{inline(rest)}</Text>
            </View>
          );
        }
        return line.trim() ? (
          <Text key={i} style={styles.line}>
            {inline(line)}
          </Text>
        ) : (
          <View key={i} style={styles.gap} />
        );
      })}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { minHeight: 400, gap: 2 },
  heading: { fontSize: 18, lineHeight: 26, fontWeight: '700', color: '#0F1A33', marginTop: 4, marginBottom: 8 },
  line: { fontSize: 16, lineHeight: 26, color: INK },
  item: { flexDirection: 'row', gap: 8 },
  itemText: { flex: 1 },
  done: { textDecorationLine: 'line-through', color: '#6C7690' },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  gap: { height: 14 },
});
