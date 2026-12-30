/**
 * Reads text aloud in the Koyal voice used on calls: the server makes the audio
 * a few sentences at a time, so the first words start sooner. If it cannot, the
 * phone's or browser's own voice reads the rest at its normal pitch.
 */
import { Platform } from 'react-native';
import { createAudioPlayer } from 'expo-audio';
import { API_BASE_URL } from '../api/client';
import { agent as agentApi } from '../api/endpoints';
import { speak, speakableText, stopSpeaking, type SpeakOptions } from './speech';
import { nativeSpeak, nativeStopSpeaking } from './nativeVoice';

const CHUNK = 300;
const MAX_CHUNKS = 12;
const STUCK_MS = 45_000;

function split(text: string): string[] {
  const sentences = text.match(/[^.!?।]+[.!?।]*\s*/g) ?? [text];
  const chunks: string[] = [];
  let next = '';
  for (let sentence of sentences) {
    if (next && next.length + sentence.length > CHUNK) {
      chunks.push(next.trim());
      next = '';
    }
    while (sentence.length > CHUNK) {
      const space = sentence.lastIndexOf(' ', CHUNK);
      const cut = space > 0 ? space : CHUNK;
      chunks.push(sentence.slice(0, cut).trim());
      sentence = sentence.slice(cut);
    }
    next += sentence;
  }
  chunks.push(next.trim());
  return chunks.filter(Boolean).slice(0, MAX_CHUNKS);
}

let turn = 0;
let halt: (() => void) | null = null;
let finish: (() => void) | null = null;

/** Plays one file to the end. Rejects if it cannot be played. */
function play(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let release = () => {};
    const done = (error?: unknown) => {
      clearTimeout(timer);
      halt = null;
      release();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => done(new Error('Audio did not finish')), STUCK_MS);
    halt = () => done();
    try {
      if (Platform.OS === 'web') {
        const audio = new window.Audio(url);
        release = () => audio.pause();
        audio.onended = () => done();
        audio.onerror = () => done(new Error('Audio could not be played'));
        audio.play().catch(done);
      } else {
        const player = createAudioPlayer(url);
        const subscription = player.addListener('playbackStatusUpdate', (status) => {
          if (status.didJustFinish) done();
        });
        release = () => {
          subscription.remove();
          player.remove();
        };
        player.play();
      }
    } catch (err) {
      done(err);
    }
  });
}

/** Stops whatever is being read; its `onEnd` still fires. */
export function stopReplyVoice(): void {
  turn += 1;
  halt?.();
  stopSpeaking();
  nativeStopSpeaking();
  const ended = finish;
  finish = null;
  if (ended) setTimeout(ended, 0);
}

export function speakReply(text: string, options: SpeakOptions = {}): void {
  stopReplyVoice();
  const mine = turn;
  const chunks = split(speakableText(text));
  finish = options.onEnd ?? null;
  const end = () => {
    if (mine !== turn) return;
    finish = null;
    options.onEnd?.();
  };
  const fetchUrl = (chunk: string) => agentApi.speech(chunk).then(({ path }) => `${API_BASE_URL}${path}`);

  void (async () => {
    let next: Promise<string> | null = null;
    for (let i = 0; i < chunks.length; i += 1) {
      try {
        const url = await (next ?? fetchUrl(chunks[i]));
        if (mine !== turn) return;
        next = i + 1 < chunks.length ? fetchUrl(chunks[i + 1]) : null;
        next?.catch(() => {});
        await play(url);
        if (mine !== turn) return;
      } catch {
        if (mine !== turn) return;
        const rest = chunks.slice(i).join(' ');
        if (Platform.OS === 'web') speak(rest, { ...options, onEnd: end });
        else nativeSpeak(rest, { ...options, onEnd: end });
        return;
      }
    }
    end();
  })();
}
