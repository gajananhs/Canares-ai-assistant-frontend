import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput as RNTextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from './Text';
import { createNativeListener, nativeListenErrorText } from '../lib/nativeVoice';
import { createListener, type Listener } from '../lib/speech';
import { colors } from '../theme';

const INK = '#111C33';
const MUTED = '#6B7A90';
const LINE = '#D5DEE8';
const RED = '#D64545';

type Icon = React.ComponentProps<typeof Feather>['name'];

/** The white card with an icon, a title, boxed fields, and Cancel beside a green action. */
export function FormCard({
  visible,
  icon,
  title,
  subtitle,
  onClose,
  onSubmit,
  submitLabel,
  submitIcon,
  disabled,
  error,
  footer,
  pinned,
  compact,
  children,
}: {
  /** Tighter spacing, for a card tall enough to need it (calendar and time wheel). */
  compact?: boolean;
  visible: boolean;
  icon: Icon;
  title: string;
  subtitle: string;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel: string;
  submitIcon: Icon;
  disabled?: boolean;
  error?: string | null;
  /** Anything that sits under the buttons, such as a delete link. */
  footer?: React.ReactNode;
  /** Stays above the buttons, so it is seen without scrolling. */
  pinned?: React.ReactNode;
  children: React.ReactNode;
}) {
  // The dialog covers the whole screen on Android, so keep clear of the system bars.
  const insets = useSafeAreaInsets();
  // Some Android dialogs report no inset for a three-button bar: allow for one.
  const bottomBar = Platform.OS === 'android' ? 48 : 0;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* The padding sits on an inner View: KeyboardAvoidingView replaces its
          own paddingBottom with the keyboard's height, which let the card run
          under the phone's bottom bar. */}
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <View
          style={[styles.backdrop, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, bottomBar) + 16 }]}
        >
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.card}>
          <ScrollView style={styles.scroll} contentContainerStyle={[styles.body, compact && styles.bodyCompact]} keyboardShouldPersistTaps="handled">
            <View style={[styles.head, compact && styles.headCompact]}>
              <View style={styles.bubble}>
                <Feather name={icon} size={20} color={INK} />
              </View>
              <View style={styles.headText}>
                <Text style={styles.title}>{title}</Text>
                <Text style={styles.sub}>{subtitle}</Text>
              </View>
            </View>

            {children}

          </ScrollView>

          <View style={[styles.foot, compact && styles.footCompact]}>
            {pinned}
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <CardActions onCancel={onClose} onSubmit={onSubmit} submitLabel={submitLabel} submitIcon={submitIcon} disabled={disabled} />
            {footer}
          </View>
        </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The card's pair of pills: an outlined way out beside the green action. */
export function CardActions({
  onCancel,
  onSubmit,
  cancelLabel = 'Cancel',
  submitLabel,
  submitIcon,
  disabled,
}: {
  onCancel: () => void;
  onSubmit: () => void;
  cancelLabel?: string;
  submitLabel: string;
  submitIcon: Icon;
  disabled?: boolean;
}) {
  return (
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" onPress={onCancel} style={[styles.button, styles.cancel]}>
        <Text style={styles.cancelText}>{cancelLabel}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={onSubmit}
        style={[styles.button, styles.submit, disabled && styles.dim]}
      >
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="cardGreen" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#14B87A" />
              <Stop offset="1" stopColor="#07804F" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#cardGreen)" />
        </Svg>
        <Feather name={submitIcon} size={17} color="#FFFFFF" />
        <Text style={styles.submitText}>{submitLabel}</Text>
      </Pressable>
    </View>
  );
}

/** A bordered box with its label inside. `voice` adds the mic and pencil. */
export function FieldBox({
  label,
  voice,
  value,
  onChangeText,
  ...input
}: TextInputProps & { label: string; voice?: boolean; value: string; onChangeText: (next: string) => void }) {
  const ref = useRef<React.ComponentRef<typeof RNTextInput>>(null);
  const listener = useRef<Listener | null>(null);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // The mic must not stay open once the field is gone.
  useEffect(() => () => listener.current?.abort(), []);

  function toggleMic() {
    if (listening) {
      listener.current?.stop();
      return;
    }
    setNote(null);
    const fill = (said: string) => onChangeText(said.slice(0, input.maxLength ?? 500));
    const handlers = {
      onPartial: fill,
      onResult: fill,
      onEnd: () => setListening(false),
      onError: (code: string) => {
        if (Platform.OS !== 'web') setNote(nativeListenErrorText(code) || null);
        else if (code !== 'no-speech') setNote('Could not hear that.');
      },
    };
    listener.current = Platform.OS === 'web' ? createListener(handlers) : createNativeListener(handlers);
    if (!listener.current) {
      setNote('Voice input is not available in this browser.');
      return;
    }
    setListening(true);
    listener.current.start();
  }

  return (
    <View style={styles.field}>
      <View style={styles.box}>
        <View style={styles.boxText}>
          <Text style={styles.boxLabel}>{label.toUpperCase()}</Text>
          <TextInput
            ref={ref}
            accessibilityLabel={label}
            value={value}
            onChangeText={onChangeText}
            placeholderTextColor={MUTED}
            numberOfLines={input.multiline && Platform.OS === 'web' ? 1 : undefined}
            {...input}
            {...(listening ? { placeholder: 'Listening…' } : null)}
            style={styles.input}
          />
        </View>
        {voice ? (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel={listening ? 'Stop listening' : `Speak the ${label.toLowerCase()}`} hitSlop={8} onPress={toggleMic}>
              <Feather name="mic" size={19} color={listening ? RED : MUTED} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Type the ${label.toLowerCase()}`} hitSlop={8} onPress={() => ref.current?.focus()}>
              <Feather name="edit-2" size={18} color={MUTED} />
            </Pressable>
          </>
        ) : null}
      </View>
      {note ? <Text style={styles.error}>{note}</Text> : null}
    </View>
  );
}

/** Rounded choices under a field. The chosen one, if any, is filled. */
export function Chips({
  items,
  selected,
  onPick,
  spread,
}: {
  items: string[];
  selected?: string;
  onPick: (item: string) => void;
  spread?: boolean;
}) {
  return (
    <View style={[styles.chips, spread && styles.chipsSpread]}>
      {items.map((item) => {
        const on = item === selected;
        return (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(item)}
            style={[styles.chip, on && styles.chipOn]}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{item}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The "Get a call back" switch under a reminder or event. */
export function CallBackRow({ value, onChange, hint }: { value: boolean; onChange: (next: boolean) => void; hint: string }) {
  return (
    <View style={styles.callRow}>
      <View style={styles.boxText}>
        <Text style={styles.callLabel}>Get a call back</Text>
        <Text style={styles.sub}>{hint}</Text>
      </View>
      <Switch
        accessibilityLabel="Get a call back"
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.surfaceRaised, true: colors.success }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

export function CardNote({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sub}>{children}</Text>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,28,51,0.34)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 400, maxHeight: '100%', backgroundColor: '#FFFFFF', borderRadius: 18, overflow: 'hidden' },
  scroll: { flexGrow: 0 },
  body: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8, gap: 12 },
  bodyCompact: { paddingTop: 14, paddingBottom: 6, gap: 8 },
  headCompact: { marginBottom: 0 },
  foot: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 18, gap: 12 },
  footCompact: { paddingBottom: 12, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  bubble: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F1F4F8', alignItems: 'center', justifyContent: 'center' },
  headText: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '700', color: INK },
  sub: { fontSize: 12.5, color: MUTED },
  field: { gap: 4 },
  box: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1, borderColor: LINE, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  boxText: { flex: 1, gap: 3 },
  boxLabel: { fontSize: 10.5, fontWeight: '600', letterSpacing: 0.4, color: MUTED },
  input: {
    fontSize: 14,
    color: INK,
    padding: 0,
    minHeight: 22,
    maxHeight: 88,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  callRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  callLabel: { fontSize: 13, fontWeight: '700', color: INK },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipsSpread: { justifyContent: 'space-between', gap: 5 },
  chip: { borderWidth: 1, borderColor: LINE, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 5, minWidth: 56, alignItems: 'center' },
  chipOn: { backgroundColor: '#E7F7EE', borderColor: '#14A06A' },
  chipText: { fontSize: 11.5, color: '#3D4A63' },
  chipTextOn: { color: '#0B6B45', fontWeight: '700' },
  error: { fontSize: 12.5, color: RED },
  actions: { flexDirection: 'row', gap: 12 },
  button: { flex: 1, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
  cancel: { borderWidth: 1, borderColor: LINE },
  cancelText: { fontSize: 14, fontWeight: '600', color: INK },
  submit: { backgroundColor: '#0E9F68' },
  submitText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  dim: { opacity: 0.55 },
});
