import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, type } from '../theme';

/**
 * A small, dependency-free markdown renderer for the assistant's replies.
 * Covers what the model actually produces in practice — headings, bold,
 * inline code, fenced code blocks, bullet/numbered lists, and bare links —
 * without pulling in a full markdown engine for a chat bubble.
 */

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  // Split on **bold**, `code`, and bare URLs, keeping the delimiters.
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/\S+)/g);
  return parts.filter(Boolean).map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <Text key={key} style={styles.bold}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <Text key={key} style={styles.inlineCode}>
          {part.slice(1, -1)}
        </Text>
      );
    }
    if (/^https?:\/\/\S+$/.test(part)) {
      // Trailing punctuation shouldn't be swallowed into the link.
      const match = part.match(/^(.*?)([.,);:]*)$/);
      const url = match ? match[1] : part;
      const trail = match ? match[2] : '';
      return (
        <React.Fragment key={key}>
          <Text style={styles.link} onPress={() => Linking.openURL(url)}>
            {url}
          </Text>
          {trail}
        </React.Fragment>
      );
    }
    return part;
  });
}

export function Markdown({ text, color }: { text: string; color?: string }) {
  const lines = (text ?? '').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let listBuffer: { ordered: boolean; text: string }[] = [];

  const flushList = (key: string) => {
    if (listBuffer.length === 0) return;
    blocks.push(
      <View key={key} style={styles.list}>
        {listBuffer.map((item, idx) => (
          <View key={idx} style={styles.listRow}>
            <Text style={[styles.listBullet, color ? { color } : null]}>{item.ordered ? `${idx + 1}.` : '•'}</Text>
            <Text style={[styles.body, color ? { color } : null]}>{renderInline(item.text, `${key}-${idx}`)}</Text>
          </View>
        ))}
      </View>
    );
    listBuffer = [];
  };

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block.
    if (line.trim().startsWith('```')) {
      flushList(`list-${i}`);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      blocks.push(
        <View key={`code-${i}`} style={styles.codeBlock}>
          <Text style={styles.codeText}>{codeLines.join('\n')}</Text>
        </View>
      );
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushList(`list-${i}`);
      const level = heading[1].length;
      blocks.push(
        <Text key={`h-${i}`} style={level === 1 ? styles.h1 : level === 2 ? styles.h2 : styles.h3}>
          {renderInline(heading[2], `h-${i}`)}
        </Text>
      );
      i++;
      continue;
    }

    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      listBuffer.push({ ordered: !!numbered, text: (bullet ?? numbered)![1] });
      i++;
      continue;
    }

    flushList(`list-${i}`);
    if (line.trim().length === 0) {
      i++;
      continue;
    }
    blocks.push(
      <Text key={`p-${i}`} style={[styles.body, color ? { color } : null]}>
        {renderInline(line, `p-${i}`)}
      </Text>
    );
    i++;
  }
  flushList('list-end');

  return <View style={styles.root}>{blocks}</View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  body: { ...type.body, color: colors.text },
  bold: { fontWeight: '700' },
  h1: { ...type.h1, color: colors.text, marginTop: spacing.xs },
  h2: { ...type.h2, color: colors.text, marginTop: spacing.xs },
  h3: { ...type.h3, color: colors.text, marginTop: spacing.xs },
  inlineCode: {
    ...type.mono,
    backgroundColor: colors.cardRaised,
    color: colors.accent2,
    paddingHorizontal: 5,
    borderRadius: 4,
  },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  list: { gap: 2 },
  listRow: { flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start' },
  listBullet: { ...type.body, color: colors.textMuted },
  codeBlock: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginVertical: spacing.xs,
  },
  codeText: { ...type.mono, color: colors.text },
});
