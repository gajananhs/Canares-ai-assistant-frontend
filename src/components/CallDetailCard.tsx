import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from './Text';
import { claimPlayback } from './CallRecording';
import { ApiError } from '../api/client';
import { calls as callsApi } from '../api/endpoints';
import { entityId, type Call } from '../api/types';

const INK = '#111C33';
const MUTED = '#5B6B82';
const LINE = '#DCE3EC';
const BLUE = '#3E6FE0';

const TONES = {
  good: { bg: '#E7F7EE', fg: '#13713F', dot: '#1DA750' },
  bad: { bg: '#FCEAEA', fg: '#B03030', dot: '#D64545' },
  plain: { bg: '#F1F4F8', fg: MUTED, dot: '#8C9AAE' },
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

/** "27 Dec 2026 • 13:18:15" */
function stamp(iso?: string): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} • ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

/** An Indian number is spaced the way it is read: +91 93879 43641. */
function spaced(number: string): string {
  return number.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');
}

function length(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
}

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(whole / 60)}:${two(whole % 60)}`;
};

const SPEEDS = [1, 1.5, 2];

/** A steady set of bar heights for one call. It is a drawn pattern, not the sound itself. */
function bars(seed: string): number[] {
  let n = 7;
  for (let i = 0; i < seed.length; i += 1) n = (n * 31 + seed.charCodeAt(i)) % 100003;
  return Array.from({ length: 56 }, () => {
    n = (n * 75 + 74) % 65537;
    return 4 + (n % 25);
  });
}

function Player({ url, callId, seconds, autoPlay }: { url: string | null; callId: string; seconds?: number; autoPlay?: boolean }) {
  const player = useAudioPlayer(url, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [width, setWidth] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);
  const heights = useMemo(() => bars(callId), [callId]);

  const pause = useCallback(() => {
    try {
      player.pause();
    } catch {
      // Already released once the card has gone.
    }
  }, [player]);

  // Closing the card or leaving the screen stops the sound.
  useEffect(() => pause, [pause]);
  useFocusEffect(useCallback(() => pause, [pause]));

  // Opened by a tap on a list row: start as soon as the sound has loaded.
  const started = useRef(false);
  useEffect(() => {
    if (!autoPlay || started.current || !url || !status.isLoaded) return;
    started.current = true;
    claimPlayback(pause);
    player.play();
  }, [autoPlay, url, status.isLoaded, player, pause]);

  const total = status.duration || seconds || 0;
  const progress = total ? Math.min(1, status.currentTime / total) : 0;

  async function toggle() {
    if (!url) return;
    if (status.playing) return pause();
    if (status.duration && status.currentTime >= status.duration - 0.25) await player.seekTo(0);
    claimPlayback(pause);
    player.play();
  }

  function nextSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    player.setPlaybackRate(next);
  }

  return (
    <View style={styles.playRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause recording' : 'Play recording'}
        onPress={() => void toggle()}
        style={[styles.play, !url && styles.dim]}
      >
        <MaterialCommunityIcons name={status.playing ? 'pause' : 'play'} size={24} color="#FFFFFF" />
      </Pressable>
      <View style={styles.playBody}>
        <Pressable
          accessibilityLabel="Seek in recording"
          style={styles.wave}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e) => {
            if (width && status.duration) void player.seekTo((e.nativeEvent.locationX / width) * status.duration);
          }}
        >
          <View pointerEvents="none" style={styles.waveBars}>
            {heights.map((h, i) => (
              <View key={i} style={[styles.bar, { height: h }, i / heights.length < progress && styles.barPlayed]} />
            ))}
          </View>
          <View pointerEvents="none" style={[styles.head, { left: `${progress * 100}%` }]}>
            <View style={styles.headDot} />
          </View>
        </Pressable>
        <View style={styles.playFoot}>
          <Text style={styles.time}>
            {clock(status.currentTime)} / {clock(total)}
          </Text>
          <View style={styles.sound}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={muted ? 'Unmute' : 'Mute'}
              hitSlop={8}
              onPress={() => {
                player.muted = !muted;
                setMuted(!muted);
              }}
            >
              <Feather name={muted ? 'volume-x' : 'volume-2'} size={15} color={MUTED} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Playback speed" hitSlop={8} onPress={nextSpeed}>
              <Text style={styles.time}>{speed.toFixed(1)}×</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

function Recording({ callId, seconds, autoPlay }: { callId: string; seconds?: number; autoPlay?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    callsApi
      .recordingLink(callId)
      .then((link) => live && setUrl(link.url))
      .catch((err) => live && setError(err instanceof ApiError ? err.message : 'Could not load the recording.'));
    return () => {
      live = false;
    };
  }, [callId]);

  return (
    <View style={styles.recording}>
      <View style={styles.sectionHead}>
        <MaterialCommunityIcons name="waveform" size={18} color={INK} />
        <Text style={styles.recordingTitle}>Play Recording</Text>
      </View>
      <Player url={url} callId={callId} seconds={seconds} autoPlay={autoPlay} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

/** The same box before it is tapped. A list shows many calls, so no sound is fetched until then. */
function IdleRecording({ callId, seconds, onPlay }: { callId: string; seconds?: number; onPlay: () => void }) {
  const heights = useMemo(() => bars(callId), [callId]);
  return (
    <View style={styles.recording}>
      <View style={styles.sectionHead}>
        <MaterialCommunityIcons name="waveform" size={18} color={INK} />
        <Text style={styles.recordingTitle}>Play Recording</Text>
      </View>
      <View style={styles.playRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Play recording" onPress={onPlay} style={styles.play}>
          <MaterialCommunityIcons name="play" size={24} color="#FFFFFF" />
        </Pressable>
        <View style={styles.playBody}>
          <Pressable accessibilityLabel="Play recording from the start" onPress={onPlay} style={styles.wave}>
            <View pointerEvents="none" style={styles.waveBars}>
              {heights.map((h, i) => (
                <View key={i} style={[styles.bar, { height: h }]} />
              ))}
            </View>
          </Pressable>
          <View style={styles.playFoot}>
            <Text style={styles.time}>0:00 / {clock(seconds ?? 0)}</Text>
            <View style={styles.sound}>
              <Feather name="volume-2" size={15} color={MUTED} />
              <Text style={styles.time}>1.0×</Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

/** A call's AI summary and recording, drawn the same wherever a call is shown. */
export function CallExtras({ call, lazy }: { call: Call; lazy?: boolean }) {
  const [opened, setOpened] = useState(false);
  const callId = entityId(call);
  return (
    <>
      {call.summary ? (
        <View style={styles.summary}>
          <View style={styles.sectionHead}>
            <MaterialCommunityIcons name="creation" size={17} color={BLUE} />
            <Text style={styles.summaryTitle}>AI SUMMARY</Text>
          </View>
          <Text style={styles.summaryText}>{call.summary}</Text>
        </View>
      ) : null}
      {!call.metadata?.recordingUrl ? null : lazy && !opened ? (
        <IdleRecording callId={callId} seconds={call.durationSeconds} onPlay={() => setOpened(true)} />
      ) : (
        <Recording key={callId} callId={callId} seconds={call.durationSeconds} autoPlay={lazy} />
      )}
    </>
  );
}

/** Everything about one call in the log. */
export function CallDetailCard({
  call,
  name,
  number,
  missed,
  onClose,
  onCallBack,
}: {
  call: Call | null;
  /** The saved contact's name, or the number itself. */
  name: string;
  number: string;
  missed: boolean;
  onClose: () => void;
  onCallBack: () => void;
}) {
  if (!call) return null;
  const outgoing = call.direction === 'outbound';
  const tone = missed ? TONES.bad : TONES.good;
  const done = call.status === 'completed';
  const statusTone = done ? TONES.good : call.status === 'failed' ? TONES.bad : TONES.plain;
  const status = missed ? 'Missed' : (call.status ?? '').replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const saved = name !== number;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.card}>
          <View style={styles.grabber} />
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
            <View style={styles.top}>
              <View style={[styles.avatar, missed && { backgroundColor: TONES.bad.bg }]}>
                <MaterialCommunityIcons
                  name={outgoing ? 'phone-outgoing' : missed ? 'phone-missed' : 'phone-incoming'}
                  size={24}
                  color={missed ? TONES.bad.dot : '#1E9E8A'}
                />
              </View>
              <View style={styles.topText}>
                <Text style={styles.title}>{saved ? name : spaced(number)}</Text>
                {saved ? <Text style={styles.meta}>{spaced(number)}</Text> : null}
                <View style={styles.line}>
                  <View style={[styles.pill, { backgroundColor: tone.bg }]}>
                    <Feather name={outgoing ? 'arrow-up-right' : 'arrow-down-left'} size={14} color={tone.fg} />
                    <Text style={[styles.pillText, { color: tone.fg }]}>{outgoing ? 'Outgoing call' : 'Incoming call'}</Text>
                  </View>
                  {typeof call.durationSeconds === 'number' ? <Text style={styles.meta}>{length(call.durationSeconds)}</Text> : null}
                </View>
              </View>
            </View>

            <View style={styles.line}>
              <Text style={styles.meta}>{stamp(call.createdAt)}</Text>
              {status ? (
                <>
                  <Text style={styles.sep}>•</Text>
                  <View style={[styles.pill, { backgroundColor: statusTone.bg }]}>
                    <View style={[styles.statusDot, { backgroundColor: statusTone.dot }]} />
                    <Text style={[styles.pillText, { color: statusTone.fg }]}>{status}</Text>
                  </View>
                </>
              ) : null}
            </View>

            <CallExtras key={entityId(call)} call={call} />
          </ScrollView>

          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onCallBack} style={[styles.button, styles.back]}>
              <Feather name="phone" size={16} color={MUTED} />
              <Text style={styles.buttonText}>Call back</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onClose} style={[styles.button, styles.close]}>
              <Text style={[styles.buttonText, { color: INK }]}>Close</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,28,51,0.34)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 400, maxHeight: '90%', backgroundColor: '#FFFFFF', borderRadius: 18, paddingHorizontal: 18, paddingBottom: 18 },
  grabber: { alignSelf: 'center', width: 42, height: 4, borderRadius: 2, backgroundColor: LINE, marginTop: 8, marginBottom: 14 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#E6F5F6', alignItems: 'center', justifyContent: 'center' },
  topText: { flex: 1, gap: 6 },
  title: { fontSize: 20, fontWeight: '700', color: INK },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  meta: { fontSize: 13, color: MUTED },
  sep: { fontSize: 13, color: '#9AA7BA' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12.5, fontWeight: '600' },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  summary: { borderWidth: 1, borderColor: '#C9D6F3', backgroundColor: '#EBF1FE', borderRadius: 12, padding: 14, gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryTitle: { fontSize: 12.5, fontWeight: '700', letterSpacing: 0.4, color: BLUE },
  summaryText: { fontSize: 14, lineHeight: 20, color: INK },
  recording: { borderWidth: 1, borderColor: LINE, backgroundColor: '#FAFBFD', borderRadius: 12, padding: 14, gap: 10 },
  recordingTitle: { fontSize: 13.5, fontWeight: '700', color: INK },
  playRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  play: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#1DA750', alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.5 },
  playBody: { flex: 1, gap: 4 },
  wave: { height: 30, justifyContent: 'center' },
  waveBars: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { width: 2, borderRadius: 1, backgroundColor: '#C3CEDD' },
  barPlayed: { backgroundColor: BLUE },
  head: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: BLUE, justifyContent: 'center', alignItems: 'center' },
  headDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: BLUE },
  playFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  time: { fontSize: 12, color: MUTED },
  sound: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  error: { fontSize: 12.5, color: '#D64545' },
  actions: { flexDirection: 'row', gap: 12, marginTop: 16 },
  button: { flex: 1, height: 40, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  back: { borderWidth: 1, borderColor: '#B9C5D6' },
  close: { backgroundColor: '#E3E9F1' },
  buttonText: { fontSize: 14, fontWeight: '600', color: MUTED },
});
