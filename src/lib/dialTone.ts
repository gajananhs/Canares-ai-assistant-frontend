/** The tone a phone makes for each keypad key. */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

const TONES: Record<string, number> = {
  '1': require('../../assets/dtmf/1.wav'),
  '2': require('../../assets/dtmf/2.wav'),
  '3': require('../../assets/dtmf/3.wav'),
  '4': require('../../assets/dtmf/4.wav'),
  '5': require('../../assets/dtmf/5.wav'),
  '6': require('../../assets/dtmf/6.wav'),
  '7': require('../../assets/dtmf/7.wav'),
  '8': require('../../assets/dtmf/8.wav'),
  '9': require('../../assets/dtmf/9.wav'),
  '*': require('../../assets/dtmf/star.wav'),
  '0': require('../../assets/dtmf/0.wav'),
  '#': require('../../assets/dtmf/hash.wav'),
};

// One player per key, made on first use, so quick presses do not cut each other off.
const players = new Map<string, AudioPlayer>();

export function playDialTone(key: string): void {
  // Long-pressing 0 types '+', which sounds like the 0 key.
  const name = key === '+' ? '0' : key;
  const tone = TONES[name];
  if (!tone) return;
  try {
    let player = players.get(name);
    if (!player) {
      player = createAudioPlayer(tone);
      players.set(name, player);
      player.play();
      return;
    }
    const ready = player;
    void ready.seekTo(0).then(() => ready.play()).catch(() => {});
  } catch {
    // A silent keypad still dials.
  }
}
