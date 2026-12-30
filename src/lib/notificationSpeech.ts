/**
 * Speaks a notification's title and body aloud, wherever the person is in the
 * app, in the same voice as the Assistant tab's replies.
 */
import { speakReply } from './replyVoice';
import { speakableText, VOICE_TONE } from './speech';

export function speakNotification(title: string, body: string): void {
  const text = speakableText(`${title}. ${body}`);
  if (!text) return;
  speakReply(text, { lang: 'en-IN', pitch: VOICE_TONE.pitch, rate: VOICE_TONE.rate });
}
