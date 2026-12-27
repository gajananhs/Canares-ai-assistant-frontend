import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View, TextInput as RNTextInput } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import Feather from '@expo/vector-icons/Feather';
import { Text, TextInput } from './Text';
import { createNativeListener, nativeListenErrorText } from '../lib/nativeVoice';
import { createListener, type Listener } from '../lib/speech';

const INK = '#111C33';
const MUTED = '#6B7A90';
const LINE = '#D5DEE8';

const QUICK = [
  { label: 'Call me back', message: 'Please call me back' },
  { label: 'Running late', message: "I'm running late" },
  { label: 'Can we talk?', message: 'Can we talk?' },
  { label: 'Urgent', message: "It's urgent, please call me back" },
];

/** "What would you like to say?": the card shown before a manual call is placed. */
export function CallMessageCard({
  visible,
  message,
  onChange,
  onClose,
  onCall,
  calling,
  error,
}: {
  visible: boolean;
  message: string;
  onChange: (next: string) => void;
  onClose: () => void;
  onCall: () => void;
  calling: boolean;
  error: string | null;
}) {
  const input = useRef<React.ComponentRef<typeof RNTextInput>>(null);
  const listener = useRef<Listener | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  // The mic must not stay open once the card is gone.
  useEffect(() => {
    if (!visible) return;
    return () => {
      listener.current?.abort();
      listener.current = null;
      setListening(false);
      setVoiceNote(null);
    };
  }, [visible]);

  function toggleMic() {
    if (listening) {
      listener.current?.stop();
      return;
    }
    setVoiceNote(null);
    const handlers = {
      onResult: (said: string) => onChange(said.slice(0, 500)),
      onEnd: () => setListening(false),
      onError: (code: string) => {
        if (Platform.OS !== 'web') setVoiceNote(nativeListenErrorText(code) || null);
        else if (code !== 'no-speech') setVoiceNote('Could not hear that.');
      },
    };
    listener.current = Platform.OS === 'web' ? createListener(handlers) : createNativeListener(handlers);
    if (!listener.current) {
      setVoiceNote('Voice input is not available in this browser.');
      return;
    }
    setListening(true);
    listener.current.start();
  }

  const ready = !calling && message.trim().length > 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.card}>
          <View style={styles.head}>
            <View style={styles.bubble}>
              <Feather name="message-circle" size={20} color={INK} />
            </View>
            <View style={styles.headText}>
              <Text style={styles.title}>What would you like to say?</Text>
              <Text style={styles.sub}>Your note will be sent with the call</Text>
            </View>
          </View>

          <View style={styles.box}>
            <View style={styles.boxText}>
              <Text style={styles.boxLabel}>MESSAGE</Text>
              <TextInput
                ref={input}
                accessibilityLabel="Message"
                value={message}
                onChangeText={onChange}
                placeholder={listening ? 'Listening…' : 'Please call me back at 7 PM'}
                placeholderTextColor={MUTED}
                multiline
                numberOfLines={Platform.OS === 'web' ? 1 : undefined}
                maxLength={500}
                style={styles.input}
              />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={listening ? 'Stop listening' : 'Speak your message'} hitSlop={8} onPress={toggleMic}>
              <Feather name="mic" size={19} color={listening ? '#D64545' : MUTED} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Type your message" hitSlop={8} onPress={() => input.current?.focus()}>
              <Feather name="edit-2" size={18} color={MUTED} />
            </Pressable>
          </View>

          <View style={styles.chips}>
            {QUICK.map((quick) => (
              <Pressable key={quick.label} accessibilityRole="button" onPress={() => onChange(quick.message)} style={styles.chip}>
                <Text style={styles.chipText}>{quick.label}</Text>
              </Pressable>
            ))}
          </View>

          {error || voiceNote ? <Text style={styles.error}>{error ?? voiceNote}</Text> : null}

          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} style={[styles.button, styles.cancel]}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !ready }}
              disabled={!ready}
              onPress={onCall}
              style={[styles.button, styles.call, !ready && styles.dim]}
            >
              <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
                <Defs>
                  <LinearGradient id="callGreen" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#14B87A" />
                    <Stop offset="1" stopColor="#07804F" />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#callGreen)" />
              </Svg>
              <Feather name="phone" size={17} color="#FFFFFF" />
              <Text style={styles.callText}>{calling ? 'Calling…' : 'Call'}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,28,51,0.34)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 400, backgroundColor: '#FFFFFF', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 20, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  bubble: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F1F4F8', alignItems: 'center', justifyContent: 'center' },
  headText: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '700', color: INK },
  sub: { fontSize: 12.5, color: MUTED },
  box: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1, borderColor: LINE, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  boxText: { flex: 1, gap: 3 },
  boxLabel: { fontSize: 10.5, fontWeight: '600', letterSpacing: 0.4, color: MUTED },
  input: { fontSize: 14, color: INK, padding: 0, minHeight: 22, maxHeight: 88 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 5 },
  chip: { borderWidth: 1, borderColor: LINE, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 5 },
  chipText: { fontSize: 11.5, color: '#3D4A63' },
  error: { fontSize: 12.5, color: '#D64545' },
  actions: { flexDirection: 'row', gap: 12, marginTop: 10 },
  button: { flex: 1, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
  cancel: { borderWidth: 1, borderColor: LINE },
  cancelText: { fontSize: 14, fontWeight: '600', color: INK },
  call: { backgroundColor: '#0E9F68' },
  callText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  dim: { opacity: 0.55 },
});
