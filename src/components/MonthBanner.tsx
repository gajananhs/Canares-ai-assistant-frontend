import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { monthYearLabel } from '../lib/datetime';
import { type } from '../theme';

const VIEW_W = 400;
const VIEW_H = 132;

/**
 * One small, original motif per month — evokes the season without copying
 * any existing calendar app's artwork. Deliberately simple flat shapes, not
 * a literal scene, so each month reads as distinct at a glance while taking
 * almost no space in the bundle.
 */
type Motif = (props: { accent: string; accentSoft: string }) => React.ReactElement;

const sun: Motif = ({ accent }) => (
  <>
    <Circle cx={336} cy={40} r={22} fill={accent} opacity={0.9} />
    {[0, 45, 90, 135].map((deg) => (
      <Path
        key={deg}
        d="M336 8 L336 -2"
        stroke={accent}
        strokeWidth={3}
        strokeLinecap="round"
        transform={`rotate(${deg} 336 40)`}
        opacity={0.5}
      />
    ))}
  </>
);

const snow: Motif = ({ accent }) => (
  <>
    {[
      [60, 30],
      [110, 60],
      [320, 24],
      [360, 70],
      [250, 20],
    ].map(([cx, cy], i) => (
      <Circle key={i} cx={cx} cy={cy} r={3.2} fill={accent} opacity={0.85} />
    ))}
  </>
);

const bud: Motif = ({ accent, accentSoft }) => (
  <>
    <Path d="M40 132 C40 95 60 80 60 80 C60 80 80 95 80 132 Z" fill={accentSoft} />
    <Circle cx={60} cy={76} r={7} fill={accent} />
  </>
);

const bloom: Motif = ({ accent, accentSoft }) => (
  <>
    {[0, 72, 144, 216, 288].map((deg) => (
      <Path
        key={deg}
        d="M340 50 C348 38 356 38 356 26 C356 38 364 38 340 50 Z"
        fill={accentSoft}
        transform={`rotate(${deg} 340 44)`}
      />
    ))}
    <Circle cx={340} cy={44} r={6} fill={accent} />
  </>
);

const kite: Motif = ({ accent, accentSoft }) => (
  <>
    <Path d="M330 20 L350 40 L330 60 L310 40 Z" fill={accentSoft} stroke={accent} strokeWidth={1.5} />
    <Path d="M330 60 C332 80 322 90 318 100" stroke={accent} strokeWidth={1.5} fill="none" opacity={0.6} />
  </>
);

const wave: Motif = ({ accent }) => (
  <Path
    d="M20 100 Q 50 85 80 100 T 140 100 T 200 100"
    stroke={accent}
    strokeWidth={3}
    fill="none"
    strokeLinecap="round"
    opacity={0.7}
  />
);

const rain: Motif = ({ accent }) => (
  <>
    {[0, 1, 2, 3].map((i) => (
      <Path
        key={i}
        d={`M${300 + i * 16} 24 L${292 + i * 16} 56`}
        stroke={accent}
        strokeWidth={2.5}
        strokeLinecap="round"
        opacity={0.6}
      />
    ))}
  </>
);

const leaf: Motif = ({ accent, accentSoft }) => (
  <>
    <Path d="M330 60 C310 40 310 10 340 8 C342 38 350 50 330 60 Z" fill={accentSoft} stroke={accent} strokeWidth={1} />
    <Path d="M332 58 L340 12" stroke={accent} strokeWidth={1.2} opacity={0.6} />
  </>
);

const lantern: Motif = ({ accent, accentSoft }) => (
  <>
    <Path d="M330 20 L350 20 L346 56 L334 56 Z" fill={accentSoft} stroke={accent} strokeWidth={1.2} />
    <Path d="M335 20 L335 10 M345 20 L345 10" stroke={accent} strokeWidth={1.2} />
  </>
);

const star: Motif = ({ accent }) => (
  <>
    {[
      [320, 30],
      [350, 20],
      [340, 55],
    ].map(([cx, cy], i) => (
      <Path
        key={i}
        d={`M${cx} ${cy - 5} L${cx + 1.5} ${cy - 1.5} L${cx + 5} ${cy} L${cx + 1.5} ${cy + 1.5} L${cx} ${cy + 5} L${cx - 1.5} ${cy + 1.5} L${cx - 5} ${cy} L${cx - 1.5} ${cy - 1.5} Z`}
        fill={accent}
        opacity={0.8}
      />
    ))}
  </>
);

const wreath: Motif = ({ accent, accentSoft }) => (
  <>
    <Circle cx={340} cy={40} r={24} fill="none" stroke={accentSoft} strokeWidth={8} />
    <Circle cx={340} cy={64} r={4} fill={accent} />
  </>
);

/** index 0 = January .. 11 = December. */
const MONTH_THEMES: { top: string; bottom: string; accent: string; accentSoft: string; motif: Motif }[] = [
  { top: '#A9CDEE', bottom: '#DCEBFB', accent: '#2E6CA8', accentSoft: '#FFFFFF', motif: snow }, // Jan
  { top: '#B7D6ED', bottom: '#E3EFFB', accent: '#3E7FB8', accentSoft: '#FFFFFF', motif: snow }, // Feb
  { top: '#B9DFC3', bottom: '#E6F3EA', accent: '#2F8C4A', accentSoft: '#D9F0DD', motif: bud }, // Mar
  { top: '#F3C3D6', bottom: '#FCEFF4', accent: '#C23E72', accentSoft: '#F9DCE8', motif: bloom }, // Apr
  { top: '#F7DC8C', bottom: '#FFF6DE', accent: '#B8790F', accentSoft: '#F6E3B0', motif: kite }, // May
  { top: '#9FDDCB', bottom: '#E7F6F3', accent: '#1C7F67', accentSoft: '#CDEEE4', motif: wave }, // Jun
  { top: '#F6C078', bottom: '#FFF2E2', accent: '#C97314', accentSoft: '#F7DCAE', motif: sun }, // Jul
  { top: '#A7CBF2', bottom: '#E8F2FF', accent: '#2E64A8', accentSoft: '#D2E3F7', motif: rain }, // Aug
  { top: '#D9C488', bottom: '#F4EFE0', accent: '#8A6116', accentSoft: '#E9D6A8', motif: leaf }, // Sep
  { top: '#E8A26C', bottom: '#FBEADD', accent: '#A6481A', accentSoft: '#F3D2B2', motif: leaf }, // Oct
  { top: '#E79484', bottom: '#FCE8E3', accent: '#A8401F', accentSoft: '#F4D2C4', motif: lantern }, // Nov
  { top: '#B0A9E0', bottom: '#EAEAF7', accent: '#49408F', accentSoft: '#FFFFFF', motif: wreath }, // Dec
];

/**
 * Stands in for a calendar app's photo/illustration month divider, without
 * reproducing any specific app's artwork — an original gradient plus a tiny
 * seasonal motif per month, with the month/year set as real, selectable text
 * over it rather than baked into the image.
 */
export function MonthBanner({ date }: { date: Date }) {
  const theme = MONTH_THEMES[date.getMonth()];
  const Motif = theme.motif;
  return (
    <View style={styles.wrap}>
      <Svg width="100%" height={VIEW_H} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={theme.top} />
            <Stop offset="1" stopColor={theme.bottom} />
          </LinearGradient>
        </Defs>
        <Path d={`M0 0 L${VIEW_W} 0 L${VIEW_W} ${VIEW_H} L0 ${VIEW_H} Z`} fill="url(#sky)" />
        <Motif accent={theme.accent} accentSoft={theme.accentSoft} />
      </Svg>
      <Text style={styles.label}>{monthYearLabel(date)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', marginBottom: 4, borderRadius: 10, overflow: 'hidden' },
  label: {
    position: 'absolute',
    left: 16,
    bottom: 14,
    ...type.h1,
    fontSize: 22,
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
