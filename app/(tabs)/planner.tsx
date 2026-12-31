import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type TextInputProps } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useFocusEffect, useNavigation } from 'expo-router';
import { planner } from '../../src/api/endpoints';
import type { PlanCycle, PlanDay, PlanGoal, PlanItem, PlanMonth, PlanPage, PlanWeek } from '../../src/api/types';
import { Text, TextInput } from '../../src/components/Text';
import { Button, ErrorNote, Loading, SegmentedToggle } from '../../src/components/ui';
import { friendlyError } from '../../src/lib/errors';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, spacing } from '../../src/theme';

type View_ = 'day' | 'week' | 'month' | 'goals';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const HOURS = Array.from({ length: 16 }, (_, i) => `${((i + 5) % 12) + 1}:00 ${i + 6 < 12 ? 'am' : 'pm'}`);
const CYCLE_DAYS = 90;

/** Calendar arithmetic on YYYY-MM-DD, done in UTC so no time zone can move the day. */
const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const addDays = (date: string, n: number) => {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const addMonths = (date: string, n: number) => {
  const d = utc(`${date.slice(0, 7)}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
const todayKey = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
const show = (date: string, options: Intl.DateTimeFormatOptions) =>
  utc(date).toLocaleDateString(undefined, { timeZone: 'UTC', ...options });

/** `list` padded to `length`, with `at` changed. */
function put<T>(list: T[], at: number, value: T, length: number, blank: () => T): T[] {
  const next = Array.from({ length: Math.max(length, list.length) }, (_, i) => list[i] ?? blank());
  next[at] = value;
  return next;
}
const empty = () => '';

/** A line to write on, ruled like the paper page. */
function Line({ label, style, ...props }: TextInputProps & { label: string }) {
  return (
    <TextInput
      accessibilityLabel={label}
      placeholderTextColor={colors.textMuted}
      {...props}
      style={[styles.line, props.multiline && styles.area, style]}
    />
  );
}

/** Each part of a page has its own colour, so the eye finds it at once. */
const TONES = {
  blue: { ink: '#2F5FD0', soft: '#E9F0FF' },
  green: { ink: '#157A55', soft: '#E3F6EE' },
  amber: { ink: '#9A6400', soft: '#FBF0D8' },
  violet: { ink: '#5B45C2', soft: '#EFEBFF' },
  rose: { ink: '#B13642', soft: '#FCE8EA' },
  teal: { ink: '#0E7490', soft: '#E0F4F8' },
};

function Section({ title, icon, tone, right, children }: { title: string; icon: keyof typeof Feather.glyphMap; tone: keyof typeof TONES; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={[styles.badge, { backgroundColor: TONES[tone].soft }]}>
          <Feather name={icon} size={18} color={TONES[tone].ink} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function Tick({ on, label, onPress, square }: { on: boolean; label: string; onPress: () => void; square?: boolean }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      hitSlop={8}
      style={[styles.tick, square && styles.square, on && styles.tickOn]}
    >
      {on ? <Feather name="check" size={13} color={colors.surface} /> : null}
    </Pressable>
  );
}

/** A tick list whose last line is always free to write the next entry on. */
function Checklist<T extends PlanItem>({ label, items, make, onChange }: { label: string; items: T[]; make: (text: string) => T; onChange: (next: T[]) => void }) {
  return (
    <View>
      {[...items, null].map((item, i) => (
        <View key={i} style={styles.row}>
          <Tick
            on={Boolean(item?.done)}
            label={item?.text || label}
            onPress={() => item && onChange(items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
          />
          <Line
            label={`${label} ${i + 1}`}
            style={[styles.grow, item?.done && styles.struck]}
            value={item?.text ?? ''}
            maxLength={300}
            onChangeText={(text) => onChange(item ? items.map((x, j) => (j === i ? { ...x, text } : x)) : [...items, make(text)])}
          />
          {item ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label} ${i + 1}`} hitSlop={8} onPress={() => onChange(items.filter((_, j) => j !== i))}>
              <Feather name="x" size={14} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const plain = (text: string): PlanItem => ({ text, done: false });

function DayPage({ day, date, carry, menu, set }: { day: PlanDay; date: string; carry: PlanPage['carry']; menu?: PlanWeek['menu'][number]; set: (next: PlanDay) => void }) {
  const change = (patch: Partial<PlanDay>) => set({ ...day, ...patch });
  const weekday = (utc(date).getUTCDay() + 6) % 7;
  const pending = carry.filter((c) => !day.todos.some((t) => t.text === c.text));
  return (
    <>
      <View style={styles.letters}>
        {LETTERS.map((l, i) => (
          <Text key={i} style={[styles.letter, i === weekday && styles.letterOn]}>{l}</Text>
        ))}
      </View>

      <Section title="Morning thoughts" icon="sun" tone="amber">
      <Line label="Morning thoughts" multiline value={day.morning} onChangeText={(morning) => change({ morning })} placeholder="How are you feeling? What is today's focus?" />

      </Section>
      <Section title="Hourly schedule" icon="clock" tone="blue">
      {HOURS.map((hour, i) => (
        <View key={hour} style={styles.row}>
          <Text style={[styles.hour, day.schedule[i] ? styles.hourOn : null]}>{hour}</Text>
          <Line label={hour} style={styles.grow} maxLength={300} value={day.schedule[i] ?? ''} onChangeText={(t) => change({ schedule: put(day.schedule, i, t, 16, empty) })} />
        </View>
      ))}

      </Section>
      <Section title="Today’s to-do list" icon="check-square" tone="green">
      {pending.length ? (
        <Button title={`Bring over ${pending.length} unfinished from yesterday`} variant="link" onPress={() => change({ todos: [...day.todos, ...pending] })} />
      ) : null}
      {(['work', 'personal'] as const).map((list) => (
        <View key={list}>
          <Text style={[styles.sub, { color: TONES[list === 'work' ? 'blue' : 'green'].ink }]}>{list === 'work' ? 'Work' : 'Personal'}</Text>
          <Checklist
            label={`${list} to-do`}
            items={day.todos.filter((t) => t.list === list)}
            make={(text) => ({ text, done: false, list })}
            onChange={(next) => change({ todos: list === 'work' ? [...next, ...day.todos.filter((t) => t.list !== 'work')] : [...day.todos.filter((t) => t.list !== 'personal'), ...next] })}
          />
        </View>
      ))}

      </Section>
      <Section title="Calls" icon="phone" tone="teal">
      <Checklist label="Call" items={day.calls} make={plain} onChange={(calls) => change({ calls })} />
      </Section>
      <Section title="Emails" icon="mail" tone="violet">
      <Checklist label="Email" items={day.emails} make={plain} onChange={(emails) => change({ emails })} />
      </Section>
      <Section title="Appointments" icon="calendar" tone="rose">
      <Checklist label="Appointment" items={day.appointments} make={plain} onChange={(appointments) => change({ appointments })} />

      </Section>
      <Section title="Meals" icon="coffee" tone="amber">
      {(['breakfast', 'lunch', 'dinner'] as const).map((meal) => (
        <View key={meal} style={styles.row}>
          <Text style={styles.hour}>{meal[0].toUpperCase() + meal.slice(1)}</Text>
          {/* The week's menu shows faintly until something else is written. */}
          <Line label={meal} style={styles.grow} maxLength={300} value={day[meal]} placeholder={menu?.[meal]} onChangeText={(t) => change({ [meal]: t })} />
        </View>
      ))}
      <View style={styles.row}>
        <Text style={styles.hour}>Water</Text>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} glasses of water`} hitSlop={4} onPress={() => change({ water: day.water === n ? n - 1 : n })} style={styles.drop}>
            <Feather name="droplet" size={26} color={n <= day.water ? colors.blue500 : colors.border} />
          </Pressable>
        ))}
      </View>

      </Section>
      <Section title="Notes" icon="edit-3" tone="blue">
      <Line label="Notes" multiline style={styles.tall} value={day.notes} onChangeText={(notes) => change({ notes })} />

      </Section>
      <Section title="Rate your day" icon="star" tone="violet">
      <View style={styles.chips}>
        {(['ok', 'good', 'awesome'] as const).map((r) => (
          <Pressable key={r} accessibilityRole="button" accessibilityState={{ selected: day.rating === r }} onPress={() => change({ rating: day.rating === r ? '' : r })} style={[styles.chip, day.rating === r && styles.chipOn]}>
            <Text style={[styles.chipText, day.rating === r && styles.chipTextOn]}>{r === 'ok' ? 'Ok' : r[0].toUpperCase() + r.slice(1)}</Text>
          </Pressable>
        ))}
      </View>

      </Section>
      <Section title="For a better tomorrow" icon="moon" tone="teal">
      <Line label="For a better tomorrow" multiline value={day.tomorrow} onChangeText={(tomorrow) => change({ tomorrow })} placeholder="What are you looking forward to?" />
      {([['exercise', 'Exercise'], ['relaxation', 'Guilt-free relaxation'], ['meditation', 'Meditation']] as const).map(([key, name]) => (
        <View key={key} style={styles.row}>
          <Tick on={day[key]} label={name} onPress={() => change({ [key]: !day[key] })} />
          <Text style={styles.text}>{name}</Text>
        </View>
      ))}
      </Section>
    </>
  );
}

function WeekPage({ week, weekStart, set }: { week: PlanWeek; weekStart: string; set: (next: PlanWeek) => void }) {
  const change = (patch: Partial<PlanWeek>) => set({ ...week, ...patch });
  const habit = () => ({ name: '', days: Array<boolean>(7).fill(false) });
  const meals = () => ({ breakfast: '', lunch: '', dinner: '' });
  const expense = () => ({ item: '', amounts: Array<number>(7).fill(0) });
  const total = week.expenses.reduce((sum, e) => sum + e.amounts.reduce((a, b) => a + b, 0), 0);
  const letters = (
    <View style={styles.seven}>
      {LETTERS.map((l, i) => (
        <Text key={i} style={styles.sevenHead}>{l}</Text>
      ))}
    </View>
  );
  return (
    <>
      <Section title="Weekly overview" icon="calendar" tone="blue">
      {WEEKDAYS.map((name, i) => (
        <View key={name} style={styles.row}>
          <Text style={styles.hour}>{name} {utc(addDays(weekStart, i)).getUTCDate()}</Text>
          <Line label={name} style={styles.grow} maxLength={1000} value={week.days[i] ?? ''} onChangeText={(t) => change({ days: put(week.days, i, t, 7, empty) })} />
        </View>
      ))}

      </Section>
      <Section title="Top 3 goals" icon="target" tone="rose">
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.row}>
          <Text style={styles.number}>{i + 1}.</Text>
          <Line label={`Top goal ${i + 1}`} style={styles.grow} maxLength={1000} value={week.top[i] ?? ''} onChangeText={(t) => change({ top: put(week.top, i, t, 3, empty) })} />
        </View>
      ))}

      </Section>
      <Section title="Important to-do list" icon="check-square" tone="green">
      <Checklist label="To-do" items={week.todos} make={plain} onChange={(todos) => change({ todos })} />

      </Section>
      <Section title="Habit and exercise tracker" icon="repeat" tone="violet">
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const row = week.habits[i] ?? habit();
        const save = (next: typeof row) => change({ habits: put(week.habits, i, next, 6, habit) });
        return (
          <View key={i} style={styles.block}>
            <View style={styles.row}>
              <Text style={styles.number}>{i + 1}.</Text>
              <Line label={`Habit ${i + 1}`} style={styles.grow} maxLength={80} value={row.name} onChangeText={(name) => save({ ...row, name })} />
            </View>
            {row.name ? (
              <View style={styles.seven}>
                {LETTERS.map((l, d) => (
                  <Pressable key={d} accessibilityRole="checkbox" accessibilityLabel={`${row.name} ${WEEKDAYS[d]}`} accessibilityState={{ checked: row.days[d] }} onPress={() => save({ ...row, days: row.days.map((x, j) => (j === d ? !x : x)) })} style={[styles.day, row.days[d] && styles.tickOn]}>
                    <Text style={[styles.dayText, row.days[d] && styles.chipTextOn]}>{l}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}

      </Section>
      <Section title="On the menu this week" icon="coffee" tone="amber">
      {WEEKDAYS.map((name, i) => {
        const row = week.menu[i] ?? meals();
        return (
          <View key={name} style={styles.row}>
            <Text style={styles.number}>{name}</Text>
            {(['breakfast', 'lunch', 'dinner'] as const).map((meal) => (
              <Line key={meal} label={`${name} ${meal}`} placeholder={meal[0].toUpperCase() + meal.slice(1)} style={styles.grow} maxLength={300} value={row[meal]} onChangeText={(t) => change({ menu: put(week.menu, i, { ...row, [meal]: t }, 7, meals) })} />
            ))}
          </View>
        );
      })}

      </Section>
      <Section title="Market list" icon="shopping-bag" tone="teal">
      <Checklist label="Market item" items={week.market} make={plain} onChange={(market) => change({ market })} />

      </Section>
      <Section title="Looking forward to this week" icon="sun" tone="amber">
      <Line label="Looking forward to" multiline value={week.lookingForward} onChangeText={(lookingForward) => change({ lookingForward })} />

      </Section>
      <Section title="Expense tracker" icon="credit-card" tone="green" right={<Text style={styles.total}>Total ₹{total.toLocaleString('en-IN')}</Text>}>
      {letters}
      {[0, 1, 2, 3, 4].map((i) => {
        const row = week.expenses[i] ?? expense();
        const save = (next: typeof row) => change({ expenses: put(week.expenses, i, next, 5, expense) });
        return (
          <View key={i} style={styles.block}>
            <View style={styles.row}>
              <Text style={styles.number}>{i + 1}.</Text>
              <Line label={`Expense ${i + 1}`} style={styles.grow} maxLength={100} value={row.item} onChangeText={(item) => save({ ...row, item })} />
            </View>
            <View style={styles.seven}>
              {row.amounts.map((amount, d) => (
                <Line key={d} label={`Expense ${i + 1} ${WEEKDAYS[d]}`} style={styles.amount} keyboardType="number-pad" maxLength={9} value={amount ? String(amount) : ''} onChangeText={(t) => save({ ...row, amounts: row.amounts.map((x, j) => (j === d ? Number(t.replace(/\D/g, '')) || 0 : x)) })} />
              ))}
            </View>
          </View>
        );
      })}
      </Section>
    </>
  );
}

function MonthPage({ page, month, date, set }: { page: PlanMonth; month: string; date: string; set: (next: PlanMonth) => void }) {
  const change = (patch: Partial<PlanMonth>) => set({ ...page, ...patch });
  const [picked, setPicked] = useState(utc(date).getUTCDate());
  const first = utc(`${month}-01`);
  const blanks = (first.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = [...Array<number>(blanks).fill(0), ...Array.from({ length }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(0);
  const chosen = Math.min(picked, length);
  return (
    <>
      <View style={styles.gridRow}>
        {LETTERS.map((l, i) => (
          <Text key={i} style={styles.sevenHead}>{l}</Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={styles.gridRow}>
          {cells.slice(r * 7, r * 7 + 7).map((n, i) => (
            <Pressable key={i} disabled={!n} accessibilityRole="button" accessibilityLabel={n ? `Day ${n}` : undefined} onPress={() => setPicked(n)} style={[styles.cell, n === chosen && styles.cellOn]}>
              {n ? <Text style={styles.cellNumber}>{n}</Text> : null}
              {n && page.dates[n] ? <Text style={styles.cellText} numberOfLines={2}>{page.dates[n]}</Text> : null}
            </Pressable>
          ))}
        </View>
      ))}
      <Section title={show(`${month}-${String(chosen).padStart(2, '0')}`, { weekday: 'long', day: 'numeric', month: 'long' })} icon="calendar" tone="blue">
      <Line label="Plan for the chosen day" multiline maxLength={300} value={page.dates[chosen] ?? ''} onChangeText={(t) => change({ dates: { ...page.dates, [chosen]: t } })} />
      </Section>
      <Section title="Things to-do" icon="check-square" tone="green">
      <Line label="Things to-do" multiline value={page.todo} onChangeText={(todo) => change({ todo })} />
      </Section>
      <Section title="Most important" icon="flag" tone="rose">
      <Line label="Most important" multiline value={page.important} onChangeText={(important) => change({ important })} />
      </Section>
      <Section title="Side notes" icon="edit-3" tone="violet">
      <Line label="Side notes" multiline style={styles.tall} value={page.side} onChangeText={(side) => change({ side })} />
      </Section>
    </>
  );
}

const noGoal = (): PlanGoal => ({ why: '', achieveBy: '', week: '', month: '', nextLabel: '', next: '' });

function GoalsPage({ cycle, areas, filled, date, set, open }: { cycle: PlanCycle; areas: string[]; filled: string[]; date: string; set: (next: PlanCycle) => void; open: (date: string) => void }) {
  const change = (patch: Partial<PlanCycle>) => set({ ...cycle, ...patch });
  const [idea, setIdea] = useState('');
  const free = [0, 1, 2].find((i) => !cycle.goals[i]?.why);
  const addIdea = () => {
    if (!idea.trim()) return;
    change({ ideas: [...cycle.ideas, idea.trim()] });
    setIdea('');
  };
  const rows = areas.map((area) => cycle.areas.find((a) => a.area === area) ?? { area, short: '', mid: '', long: '' });
  const written = new Set(filled);
  return (
    <>
      <Section title="90 days" icon="grid" tone="blue" right={<Text style={styles.total}>{filled.length} of {CYCLE_DAYS} days written</Text>}>
      <View style={styles.map}>
        {Array.from({ length: CYCLE_DAYS }, (_, i) => {
          const day = addDays(cycle.startDate, i);
          return (
            <Pressable key={day} accessibilityRole="button" accessibilityLabel={`Day ${i + 1}, ${show(day, { day: 'numeric', month: 'short' })}`} onPress={() => open(day)} style={[styles.dot, written.has(day) && styles.dotOn, day === date && styles.cellOn]}>
              <Text style={[styles.dotText, written.has(day) && styles.chipTextOn]}>{i + 1}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.titleRow}>
        <Text style={styles.text}>Started {show(cycle.startDate, { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
        {cycle.startDate !== date ? <Button title={`Start on ${show(date, { day: 'numeric', month: 'short' })} instead`} variant="link" onPress={() => change({ startDate: date })} /> : null}
      </View>

      </Section>
      <Section title="My statement" icon="message-circle" tone="violet">
      <Line label="My statement" multiline style={styles.tall} value={cycle.statement} onChangeText={(statement) => change({ statement })} placeholder="Who you are and what you are working towards" />

      </Section>
      <Section title="Mind map: dreams, goals and ideas" icon="share-2" tone="teal">
      <View style={styles.chips}>
        {cycle.ideas.map((text, i) => (
          <View key={`${i}-${text}`} style={styles.chip}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Make "${text}" a goal`}
              disabled={free === undefined}
              onPress={() => free !== undefined && change({ goals: put(cycle.goals, free, { ...(cycle.goals[free] ?? noGoal()), why: text }, 3, noGoal) })}
            >
              <Text style={styles.chipText}>{text}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${text}`} hitSlop={8} onPress={() => change({ ideas: cycle.ideas.filter((_, j) => j !== i) })}>
              <Feather name="x" size={13} color={colors.textMuted} />
            </Pressable>
          </View>
        ))}
      </View>
      <Line label="New idea" value={idea} maxLength={200} onChangeText={setIdea} onSubmitEditing={addIdea} onBlur={addIdea} placeholder="Write an idea. Tap one to make it a goal." />

      </Section>
      {[0, 1, 2].map((i) => {
        const goal = cycle.goals[i] ?? noGoal();
        const save = (patch: Partial<PlanGoal>) => change({ goals: put(cycle.goals, i, { ...goal, ...patch }, 3, noGoal) });
        return (
          <Section key={i} title={`Goal ${i + 1}`} icon="target" tone="rose">
            <Line label={`Goal ${i + 1} what and why`} multiline value={goal.why} onChangeText={(why) => save({ why })} placeholder="What and why" />
            <Line label="Achieve by" value={goal.achieveBy} maxLength={40} onChangeText={(achieveBy) => save({ achieveBy })} placeholder="Achieve by (date)" />
            <Text style={styles.sub}>In the next week</Text>
            <Line label="In the next week" multiline value={goal.week} onChangeText={(week) => save({ week })} />
            <Text style={styles.sub}>In the next month</Text>
            <Line label="In the next month" multiline value={goal.month} onChangeText={(month) => save({ month })} />
            <Line label="In the next, how long" value={goal.nextLabel} maxLength={60} onChangeText={(nextLabel) => save({ nextLabel })} placeholder="In the next … (e.g. 6 months)" style={styles.subInput} />
            <Line label="Further out" multiline value={goal.next} onChangeText={(next) => save({ next })} />
          </Section>
        );
      })}

      {rows.map((row) => (
        <Section key={row.area} title={row.area} icon="compass" tone="green">
          {([['short', 'Short term'], ['mid', 'Mid term'], ['long', 'Long term']] as const).map(([key, name]) => (
            <View key={key} style={styles.row}>
              <Text style={styles.hour}>{name}</Text>
              <Line label={`${row.area} ${name}`} style={styles.grow} multiline value={row[key]} onChangeText={(t) => change({ areas: rows.map((r) => (r.area === row.area ? { ...r, [key]: t } : r)) })} />
            </View>
          ))}
        </Section>
      ))}

      <Section title="Reflect every four weeks" icon="refresh-cw" tone="amber">
      {[0, 1, 2].map((i) => (
        <View key={i}>
          <Text style={styles.sub}>Week {(i + 1) * 4}, {show(addDays(cycle.startDate, (i + 1) * 28 - 1), { day: 'numeric', month: 'short' })}</Text>
          <Line label={`Reflection after week ${(i + 1) * 4}`} multiline value={cycle.checkins[i] ?? ''} onChangeText={(t) => change({ checkins: put(cycle.checkins, i, t, 3, empty) })} />
        </View>
      ))}
      </Section>
    </>
  );
}

/** Entries left blank are not worth keeping. */
const written = (items: PlanItem[]) => items.filter((x) => x.text.trim());

export default function Planner() {
  const contentWidth = useContentWidth();
  const [view, setView] = useState<View_>('day');
  const [date, setDate] = useState(todayKey);
  const [page, setPage] = useState<PlanPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // The view switch sits in the header, as on Calls and Notes.
  const navigation = useNavigation();
  const flushRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <SegmentedToggle<View_>
          options={[
            { value: 'day', label: 'Day', icon: 'calendar-day' },
            { value: 'week', label: 'Week', icon: 'calendar-week' },
            { value: 'month', label: 'Month', icon: 'calendar-alt' },
            { value: 'goals', label: 'Goals', icon: 'bullseye' },
          ]}
          value={view}
          onChange={(next) => {
            flushRef.current();
            setView(next);
          }}
        />
      ),
    });
  }, [navigation, view]);

  /** Pages changed but not yet saved, one per page, so typing sends one request. */
  const pending = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => Promise<unknown> }>());
  const sending = useRef(Promise.resolve());

  const send = useCallback((key: string) => {
    const entry = pending.current.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.current.delete(key);
    // One after another, so an older copy can never land on top of a newer one.
    sending.current = sending.current.then(() =>
      entry.run().then(
        () => setSaveError(null),
        (err) => setSaveError(friendlyError(err, 'Your last change was not saved. Edit it again to retry.'))
      )
    );
  }, []);
  const flush = useCallback(() => {
    for (const key of [...pending.current.keys()]) send(key);
    return sending.current;
  }, [send]);
  flushRef.current = () => void flush();
  const later = (key: string, run: () => Promise<unknown>) => {
    const old = pending.current.get(key);
    if (old) clearTimeout(old.timer);
    pending.current.set(key, { run, timer: setTimeout(() => send(key), 900) });
  };

  const latest = useRef(0);
  const load = useCallback(
    async (at: string) => {
      const ticket = ++latest.current;
      await flush();
      try {
        const next = await planner.page(at);
        // Anything typed while this was on its way is newer than what arrived.
        if (ticket === latest.current && !pending.current.size) {
          setPage(next);
          setError(null);
        }
      } catch (err) {
        if (ticket === latest.current) setError(friendlyError(err, 'The planner did not load.'));
      }
    },
    [flush]
  );

  // Reloads on every visit, so lines the assistant added are there.
  useFocusEffect(
    useCallback(() => {
      void load(date);
      return () => void flush();
    }, [date, load, flush])
  );
  useEffect(() => () => void flush(), [flush]);

  const ready = page && page.date === date ? page : null;
  const update = (patch: Partial<PlanPage>) => setPage((p) => (p ? { ...p, ...patch } : p));

  const setDay = (day: PlanDay) => {
    if (!ready) return;
    update({ day });
    later(`day:${ready.date}`, () => planner.saveDay(ready.date, { ...day, todos: written(day.todos) as PlanDay['todos'], calls: written(day.calls), emails: written(day.emails), appointments: written(day.appointments) }));
  };
  const setWeek = (week: PlanWeek) => {
    if (!ready) return;
    update({ week });
    later(`week:${ready.weekStart}`, () => planner.saveWeek(ready.weekStart, { ...week, todos: written(week.todos), market: written(week.market) }));
  };
  const setMonth = (monthPage: PlanMonth) => {
    if (!ready) return;
    update({ monthPage });
    later(`month:${ready.month}`, () => planner.saveMonth(`${ready.month}-01`, monthPage));
  };
  const setCycle = (cycle: PlanCycle) => {
    update({ cycle });
    later('cycle', () => planner.saveCycle(cycle));
  };

  const step = (by: number) =>
    setDate(view === 'month' ? addMonths(date, by) : addDays(date, view === 'week' ? by * 7 : by));
  const monday = addDays(date, -((utc(date).getUTCDay() + 6) % 7));
  const heading =
    view === 'month'
      ? show(date, { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${show(monday, { day: 'numeric', month: 'short' })} to ${show(addDays(monday, 6), { day: 'numeric', month: 'short' })}`
        : show(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const count = page?.cycle ? Math.round((utc(date).getTime() - utc(page.cycle.startDate).getTime()) / 86_400_000) + 1 : 0;

  return (
    <View style={styles.root}>
      <View style={[styles.head, { maxWidth: contentWidth }]}>
        <Text accessibilityRole="header" style={styles.screenTitle}>
          Planner
        </Text>
        {view !== 'goals' ? (
          <View style={styles.nav}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous" onPress={() => step(-1)} hitSlop={10}>
              <Feather name="chevron-left" size={22} color={colors.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to today" onPress={() => setDate(todayKey())} style={styles.navMiddle}>
              <Text style={styles.heading}>{heading}</Text>
              <Text style={styles.meta}>
                {view === 'day' && count >= 1 && count <= CYCLE_DAYS ? `Day ${count} of ${CYCLE_DAYS}` : date === todayKey() ? 'Today' : 'Tap for today'}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={() => step(1)} hitSlop={10}>
              <Feather name="chevron-right" size={22} color={colors.text} />
            </Pressable>
          </View>
        ) : null}
        <ErrorNote message={saveError ?? error} />
      </View>

      {!ready ? (
        error ? <Button title="Try again" variant="link" onPress={() => void load(date)} /> : <Loading />
      ) : (
        <ScrollView key={`${view}:${view === 'goals' ? '' : date}`} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]} keyboardShouldPersistTaps="handled">
          {view === 'day' ? (
            <DayPage day={ready.day} date={ready.date} carry={ready.carry} menu={ready.week.menu[(utc(date).getUTCDay() + 6) % 7]} set={setDay} />
          ) : view === 'week' ? (
            <WeekPage week={ready.week} weekStart={ready.weekStart} set={setWeek} />
          ) : view === 'month' ? (
            <MonthPage page={ready.monthPage} month={ready.month} date={ready.date} set={setMonth} />
          ) : ready.cycle ? (
            <GoalsPage
              cycle={ready.cycle}
              areas={ready.areas}
              filled={ready.filled}
              date={date}
              set={setCycle}
              open={(next) => {
                setDate(next);
                setView('day');
              }}
            />
          ) : (
            <View style={styles.start}>
              <Text style={styles.heading}>Start your 90 days</Text>
              <Text style={styles.meta}>Pick three goals, break them into weeks and months, and reflect every four weeks.</Text>
              <Button title="Start today" onPress={() => setCycle({ startDate: todayKey(), statement: '', ideas: [], goals: [], areas: [], checkins: [] })} />
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  head: { width: '100%', alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, alignItems: 'center', gap: spacing.sm },
  screenTitle: { alignSelf: 'flex-start', fontSize: 26, fontWeight: '700', color: colors.text },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14, marginTop: 14 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  badge: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  hourOn: { color: colors.blue500, fontWeight: '700' },
  nav: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', justifyContent: 'space-between' },
  navMiddle: { alignItems: 'center' },
  heading: { fontSize: 18, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  content: { width: '100%', alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: 96 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm },
  title: { flex: 1, fontSize: 18, fontWeight: '700', color: colors.text },
  total: { fontSize: 14, fontWeight: '700', color: colors.successText },
  sub: { fontSize: 15, fontWeight: '700', color: colors.textMuted, marginTop: spacing.md },
  subInput: { marginTop: spacing.sm },
  text: { fontSize: 16, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 42 },
  block: { marginBottom: spacing.xs },
  grow: { flex: 1, minWidth: 0 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 9, paddingHorizontal: 2, fontSize: 16, color: colors.text },
  area: { minHeight: 68, lineHeight: 23, textAlignVertical: 'top' },
  tall: { minHeight: 120 },
  struck: { textDecorationLine: 'line-through', color: colors.textMuted },
  hour: { width: 76, fontSize: 14, fontWeight: '500', color: colors.textMuted },
  number: { width: 34, fontSize: 14, fontWeight: '600', color: colors.textMuted },
  letters: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  letter: { fontSize: 14, color: colors.textMuted, width: 22, textAlign: 'center' },
  letterOn: { color: colors.surface, backgroundColor: colors.blue500, fontWeight: '700', borderRadius: 11, lineHeight: 22, overflow: 'hidden' },
  tick: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center' },
  square: { borderRadius: 3 },
  tickOn: { backgroundColor: colors.text, borderColor: colors.text },
  drop: { padding: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontSize: 15, fontWeight: '500', color: colors.text },
  chipTextOn: { color: colors.surface },
  seven: { flexDirection: 'row', justifyContent: 'space-between', gap: 4, marginTop: 6 },
  sevenHead: { flex: 1, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.textMuted },
  day: { flex: 1, maxWidth: 38, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  amount: { flex: 1, minWidth: 0, width: 0, textAlign: 'center', fontSize: 13 },
  gridRow: { flexDirection: 'row' },
  cell: { flex: 1, minHeight: 60, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, padding: 3 },
  cellOn: { borderWidth: 1.5, borderColor: colors.blue500 },
  cellNumber: { fontSize: 14, fontWeight: '700', color: colors.text },
  cellText: { fontSize: 11, lineHeight: 13, color: colors.blue500 },
  map: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  dot: { width: 34, height: 34, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.text, borderColor: colors.text },
  dotText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  start: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl },
});
