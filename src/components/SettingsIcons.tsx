import React from 'react';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { colors } from '../theme';

/**
 * Monochrome line icons for the settings toggle rows — deliberately not
 * emoji. Emoji renders as a full-colour pictogram on Android's default font
 * (see PhoneIcon's own comment in ui.tsx), which clashes with the flat,
 * single-tone icon chip these toggle rows sit in. Every icon here shares the
 * same viewBox, stroke width and rounded line caps so the set reads as one
 * family, the way a phone's own Settings app icons do.
 */

interface IconProps {
  size?: number;
  color?: string;
}

const STROKE = 1.8;

function Frame({ size = 20, children }: { size?: number; children: React.ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {children}
    </Svg>
  );
}

/** Clock face with hands at ~10:10 — reminders. */
export function AlarmIcon({ size, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Circle cx="12" cy="13" r="8" stroke={color} strokeWidth={STROKE} />
      <Path d="M12 9v4l3 2" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M9 2.5L6.5 4.5M15 2.5L17.5 4.5" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
    </Frame>
  );
}

/** Page with a header bar and a ring binding — calendar events. */
export function CalendarIcon({ size, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Path
        d="M4 6.5a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 19.5 6.5V19a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19V6.5Z"
        stroke={color}
        strokeWidth={STROKE}
      />
      <Line x1="4" y1="9.5" x2="19.5" y2="9.5" stroke={color} strokeWidth={STROKE} />
      <Line x1="8" y1="3.5" x2="8" y2="6.5" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
      <Line x1="15.5" y1="3.5" x2="15.5" y2="6.5" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
    </Frame>
  );
}

/** Speaker trapezoid with two sound-wave arcs — sound. */
export function VolumeIcon({ size, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Path d="M5 10v4h3.2L13 17.5v-11L8.2 10H5Z" stroke={color} strokeWidth={STROKE} strokeLinejoin="round" />
      <Path d="M16.3 9.3a4.6 4.6 0 0 1 0 5.4" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
      <Path d="M18.6 7a7.8 7.8 0 0 1 0 10" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
    </Frame>
  );
}

/** Phone handset with short motion lines either side — vibration. */
export function VibrateIcon({ size, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Path
        d="M8.5 4h7A1.5 1.5 0 0 1 17 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 18.5v-13A1.5 1.5 0 0 1 8.5 4Z"
        stroke={color}
        strokeWidth={STROKE}
      />
      <Line x1="10.5" y1="16.5" x2="13.5" y2="16.5" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
      <Line x1="3.5" y1="9" x2="3.5" y2="15" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
      <Line x1="1.5" y1="10.5" x2="1.5" y2="13.5" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
      <Line x1="20.5" y1="9" x2="20.5" y2="15" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
      <Line x1="22.5" y1="10.5" x2="22.5" y2="13.5" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
    </Frame>
  );
}

/** Sun — morning briefing. */
export function SunIcon({ size, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Circle cx="12" cy="12" r="4.2" stroke={color} strokeWidth={STROKE} />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <Line
          key={deg}
          x1="12"
          y1="3.2"
          x2="12"
          y2="5.2"
          stroke={color}
          strokeWidth={STROKE}
          strokeLinecap="round"
          transform={`rotate(${deg} 12 12)`}
        />
      ))}
    </Frame>
  );
}

/** Circled check — a completed task. */
export function CheckCircleIcon({ size, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Circle cx="12" cy="12" r="8.3" stroke={color} strokeWidth={STROKE} />
      <Path d="M8.3 12.3l2.4 2.4 5-5.4" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

/** Bell — asking for approval. */
export function BellIcon({ size, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Path
        d="M6 15.5v-4.2a6 6 0 0 1 12 0v4.2l1.5 2.3H4.5L6 15.5Z"
        stroke={color}
        strokeWidth={STROKE}
        strokeLinejoin="round"
      />
      <Path d="M10 19.8a2 2 0 0 0 4 0" stroke={color} strokeWidth={STROKE} strokeLinecap="round" />
    </Frame>
  );
}

/** Left-pointing chevron — the settings subpages' own back button, so it
 *  renders the same way on every platform rather than depending on
 *  React Navigation's default (which, on web, only appears when the
 *  browser's own navigation history has a prior entry to go back to). */
export function ChevronLeftIcon({ size = 20, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Path d="M15 4.5L8 12l7 7.5" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

/** Speech bubble — voice replies. */
export function SpeechIcon({ size, color = colors.text }: IconProps) {
  return (
    <Frame size={size}>
      <Path
        d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v6A2.5 2.5 0 0 1 17 15H9.5L5.5 18.5V15H7a2.5 2.5 0 0 1-2.5-2.5v-6Z"
        stroke={color}
        strokeWidth={STROKE}
        strokeLinejoin="round"
      />
    </Frame>
  );
}
