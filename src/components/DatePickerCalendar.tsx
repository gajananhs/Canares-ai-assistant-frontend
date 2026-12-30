/** A one-month calendar for choosing the day inside a form card. Past days cannot be picked. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { Text } from './Text';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function DatePickerCalendar({ value, onChange }: { value: Date; onChange: (day: Date) => void }) {
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  // Follow the chosen day when something else moves it, such as a "Tomorrow" chip.
  const [seen, setSeen] = useState(value.toDateString());
  if (seen !== value.toDateString()) {
    setSeen(value.toDateString());
    setMonth(new Date(value.getFullYear(), value.getMonth(), 1));
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const blanks = (month.getDay() + 6) % 7;
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(blanks).fill(0), ...Array.from({ length }, (_, i) => i + 1)] as number[];
  while (cells.length % 7) cells.push(0);
  const canGoBack = month > today;
  const step = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" disabled={!canGoBack} onPress={() => step(-1)} hitSlop={10}>
          <Feather name="chevron-left" size={20} color={canGoBack ? INK : FAINT} />
        </Pressable>
        <Text style={styles.month}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => step(1)} hitSlop={10}>
          <Feather name="chevron-right" size={20} color={INK} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={[styles.cell, styles.weekday]}>
            {d}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={styles.week}>
          {cells.slice(row * 7, row * 7 + 7).map((n, i) => {
            if (!n) return <View key={i} style={styles.cell} />;
            const day = new Date(month.getFullYear(), month.getMonth(), n);
            const past = day < today;
            const on = sameDay(day, value);
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={day.toDateString()}
                accessibilityState={{ selected: on, disabled: past }}
                disabled={past}
                onPress={() => onChange(day)}
                style={styles.cell}
              >
                <View style={[styles.dot, sameDay(day, today) && styles.today, on && styles.dotOn]}>
                  <Text style={[styles.day, past && styles.past, on && styles.dayOn]}>{n}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const INK = '#111C33';
const FAINT = '#C3CCD9';

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: '#D5DEE8', borderRadius: 12, padding: 8, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, paddingBottom: 4 },
  month: { fontSize: 14, fontWeight: '700', color: INK },
  week: { flexDirection: 'row' },
  cell: { flex: 1, height: 27, alignItems: 'center', justifyContent: 'center', textAlign: 'center' },
  weekday: { height: 18, fontSize: 11, fontWeight: '600', color: '#6B7A90' },
  dot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1, borderColor: '#14A06A' },
  dotOn: { backgroundColor: '#0E9F68', borderColor: '#0E9F68' },
  day: { fontSize: 13, color: INK },
  past: { color: FAINT },
  dayOn: { color: '#FFFFFF', fontWeight: '700' },
});
