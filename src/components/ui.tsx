import React, { useEffect, useRef } from 'react';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import {
  ActivityIndicator,
  Animated,
  Modal as RNModal,
  Pressable,
  StyleSheet,
  type StyleProp,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { Text, TextInput } from './Text';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, edge, radius, shadow, spacing, type } from '../theme';

/**
 * How far above the screen's bottom edge a floating action button (or
 * stack of them) should sit, so it rests just clear of the bottom tab bar.
 *
 * The tab bar's own rendered height is `72 + insets.bottom` (see
 * app/(tabs)/_layout.tsx's non-sidebar tabBarStyle) — but
 * `useBottomTabBarHeight()` (from expo-router/js-tabs), which the FAB
 * screens previously read this from, has been observed to under-report
 * that height in native Android release builds specifically: the tab bar
 * itself picks up `insets.bottom` correctly, but the measured-height
 * context the hook exposes isn't always in sync with it, leaving the FABs
 * floating well above the bar instead of just clear of it (web, where
 * insets.bottom is 0, isn't affected, which is why it only showed up in
 * the Android build). Computing the offset directly from the same formula
 * the tab bar itself uses sidesteps that mismatch on every platform.
 */
export function useFabBottomOffset(extra: number = 0): number {
  const insets = useSafeAreaInsets();
  return 72 + insets.bottom + extra;
}

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function H1({ children }: { children: React.ReactNode }) {
  return <Text style={styles.h1}>{children}</Text>;
}

export function H2({ children }: { children: React.ReactNode }) {
  return <Text style={styles.h2}>{children}</Text>;
}

export function Body({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput
        {...props}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, props.style]}
      />
    </View>
  );
}

export function Button({
  title,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  size = 'default',
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'link' | 'linkDanger';
  /** 'small' is a compact pill sized to its label, for secondary actions. */
  size?: 'default' | 'small';
}) {
  const isDisabled = disabled || loading;
  const isLink = variant === 'link' || variant === 'linkDanger';
  // A link is text only, so it is always compact regardless of size.
  const small = size === 'small' || isLink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'ghost' && styles.buttonGhost,
        variant === 'danger' && styles.buttonDanger,
        isLink && styles.buttonLink,
        pressed && !isDisabled && styles.buttonPressed,
        isDisabled && styles.buttonDisabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={
            variant === 'linkDanger'
              ? colors.dangerText
              : variant === 'primary' || variant === 'danger'
                ? colors.textOnDark
                : colors.blue500
          }
        />
      ) : (
        <Text
          style={[
            styles.buttonText,
            small && styles.buttonTextSmall,
            (variant === 'secondary' || variant === 'ghost') && styles.buttonTextDark,
            variant === 'link' && styles.buttonTextLink,
            variant === 'linkDanger' && styles.buttonTextLinkDanger,
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Pill({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const dotStyle =
    tone === 'good' ? styles.dotGood : tone === 'warn' ? styles.dotWarn : tone === 'bad' ? styles.dotBad : styles.dotNeutral;
  return (
    <View style={styles.pill}>
      {/* A small diamond marker, not a filled badge — a status indicator, not a sticker. */}
      <View style={[styles.dot, dotStyle]} />
      <Text style={styles.pillText}>{text}</Text>
    </View>
  );
}

/** A small rounded icon badge — a file-type glyph, a settings-row icon, etc. */
export function IconTile({
  icon,
  tone = 'neutral',
}: {
  icon: string | React.ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
}) {
  const bg =
    tone === 'good' ? colors.successSoft : tone === 'warn' ? colors.warningSoft : tone === 'bad' ? colors.dangerSoft : colors.surfaceRaised;
  return (
    <View style={[styles.iconTile, { backgroundColor: bg }]}>
      {typeof icon === 'string' ? <Text style={styles.iconTileGlyph}>{icon}</Text> : icon}
    </View>
  );
}

/** Thins an outline that is drawn as a filled shape, by painting over its edges. */
const trim = (on: boolean, width: number) => (on ? { stroke: colors.surface, strokeWidth: width } : null);

/** The phone-handset glyph, Font Awesome's solid "phone" mark. Font Awesome's
 *  Free tier doesn't include a "regular" (outline) style for this glyph (only
 *  Pro does), so the inactive tab draws the same path as an outline instead.
 *  The outline is 44 units wide in a 512 box — the same line weight Font
 *  Awesome's own "regular" icons use — so it sits level with the alarm,
 *  folder and calendar outlines beside it in the tab bar rather than looking
 *  hairline-thin next to them. The viewBox is padded on every side because a
 *  stroke is centred on the path's edge and this path runs right up to the
 *  box, so half the line would otherwise be cut off. Drawn as an SVG path
 *  rather than the ☎ emoji, which renders as a full-colour cartoon phone on
 *  Android's default font no matter what color is requested. */
export function PhoneIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const d =
    'M160.2 25C152.3 6.1 131.7-3.9 112.1 1.4l-5.5 1.5c-64.6 17.6-119.8 80.2-103.7 156.4 37.1 175 174.8 312.7 349.8 349.8 76.3 16.2 138.8-39.1 156.4-103.7l1.5-5.5c5.4-19.7-4.7-40.3-23.5-48.1l-97.3-40.5c-16.5-6.9-35.6-2.1-47 11.8l-38.6 47.2C233.9 335.4 177.3 277 144.8 205.3L189 169.3c13.9-11.3 18.6-30.4 11.8-47L160.2 25z';
  return (
    <Svg width={size} height={size} viewBox="-26 -26 564 564">
      <Path
        fill={filled ? color : 'none'}
        stroke={filled ? 'none' : color}
        strokeWidth={filled ? 0 : thin ? 25 : 44}
        strokeLinejoin="round"
        d={d}
      />
    </Svg>
  );
}

/** The WhatsApp glyph. Active (filled) uses the classic solid WhatsApp
 *  badge look: a solid disc with the phone receiver cut out of it in
 *  `cutoutColor`. Inactive uses the real, single official Font Awesome
 *  "whatsapp" brand path (`byPrefixAndName.fab['whatsapp']`, v7.3.1,
 *  viewBox 0 0 448 512) — a thin chat-bubble outline with the receiver cut
 *  out — filled as one shape with ordinary nonzero winding, consistent
 *  with the muted/outline look of every other inactive tab icon. Brand
 *  icons have no official regular/solid pair, so these two looks are
 *  deliberately different shapes rather than the same shape recolored. */
export function WhatsAppIcon({
  size = 22,
  color = colors.textOnDark,
  cutoutColor = colors.surface,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  cutoutColor?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  if (filled) {
    const outerCircle =
      'M476.9 161.1C435 119.1 379.2 96 319.9 96C197.5 96 97.9 195.6 97.9 318C97.9 357.1 108.1 395.3 127.5 429L96 544L213.7 513.1C246.1 530.8 282.6 540.1 319.8 540.1L319.9 540.1C442.2 540.1 544 440.5 544 318.1C544 258.8 518.8 203.1 476.9 161.1z';
    const receiver =
      'M421.1 364.5C415.6 361.7 388.3 348.3 383.2 346.5C378.1 344.6 374.4 343.7 370.7 349.3C367 354.9 356.4 367.3 353.1 371.1C349.9 374.8 346.6 375.3 341.1 372.5C308.5 356.2 287.1 343.4 265.6 306.5C259.9 296.7 271.3 297.4 281.9 276.2C283.7 272.5 282.8 269.3 281.4 266.5C280 263.7 268.9 236.4 264.3 225.3C259.8 214.5 255.2 216 251.8 215.8C248.6 215.6 244.9 215.6 241.2 215.6C237.5 215.6 231.5 217 226.4 222.5C221.3 228.1 207 241.5 207 268.8C207 296.1 226.9 322.5 229.6 326.2C232.4 329.9 268.7 385.9 324.4 410C359.6 425.2 373.4 426.5 391 423.9C401.7 422.3 423.8 410.5 428.4 397.5C433 384.5 433 373.4 431.6 371.1C430.3 368.6 426.6 367.2 421.1 364.5z';
    return (
      <Svg width={size} height={size} viewBox="0 0 640 640">
        <Path fill={color} d={outerCircle} />
        <Path fill={cutoutColor} d={receiver} />
      </Svg>
    );
  }
  const d =
    'M380.9 97.1c-41.9-42-97.7-65.1-157-65.1-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480 117.7 449.1c32.4 17.7 68.9 27 106.1 27l.1 0c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3 18.6-68.1-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1s56.2 81.2 56.1 130.5c0 101.8-84.9 184.6-186.6 184.6zM325.1 300.5c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8s-14.3 18-17.6 21.8c-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7 .9-6.9-.5-9.7s-12.5-30.1-17.1-41.2c-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2s-9.7 1.4-14.8 6.9c-5.1 5.6-19.4 19-19.4 46.3s19.9 53.7 22.6 57.4c2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4s4.6-24.1 3.2-26.4c-1.3-2.5-5-3.9-10.5-6.6z';
  return (
    <Svg width={size} height={size} viewBox="0 0 448 512">
      <Path fill={color} d={d} {...trim(thin, 14)} />
    </Svg>
  );
}

/** The reminders glyph, Font Awesome's "alarm-clock" mark — a true matched
 *  regular (outline, inactive tab) / solid (filled, active tab) pair, used
 *  in place of the ◷ "white circle with upper right quadrant" glyph, which
 *  renders as a tiny, unclear mark in most system fonts at these sizes. */
export function RemindersIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const d = filled
    ? 'M504.4 132.5c-4.5 10.5-18.4 9.8-24.9 .4-27.8-40-66.1-72.2-111-92.6-10.4-4.7-13.7-18.3-4.1-24.6 15-9.9 33-15.7 52.3-15.7 52.6 0 95.2 42.6 95.2 95.2 0 13.2-2.7 25.8-7.6 37.3zm-471.9 .4c-6.5 9.4-20.5 10.1-24.9-.4-4.9-11.5-7.6-24.1-7.6-37.3 0-52.6 42.6-95.2 95.2-95.2 19.3 0 37.3 5.8 52.3 15.7 9.6 6.3 6.3 19.9-4.1 24.6-44.8 20.4-83.1 52.6-111 92.6zM390.2 467.4C352.8 495.4 306.3 512 256 512s-96.8-16.6-134.1-44.6L86.6 502.6c-12.5 12.5-32.8 12.5-45.3 0s-12.5-32.8 0-45.3l35.2-35.2C48.6 384.8 32 338.3 32 288 32 164.3 132.3 64 256 64S480 164.3 480 288c0 50.3-16.6 96.8-44.6 134.2l35.2 35.2c12.5 12.5 12.5 32.8 0 45.3s-32.8 12.5-45.3 0l-35.2-35.2zM280 184c0-13.3-10.7-24-24-24s-24 10.7-24 24l0 104c0 6.4 2.5 12.5 7 17l56 56c9.4 9.4 24.6 9.4 33.9 0s9.4-24.6 0-33.9l-49-49 0-94.1z'
    : 'M402.6 50.2c-5.4 1.7-11.3 1.8-16.2-.9-5.8-3.2-11.8-6.2-17.8-8.9-10.4-4.7-13.7-18.3-4.1-24.6 15-9.9 33-15.7 52.3-15.7 52.6 0 95.2 42.6 95.2 95.2 0 13.2-2.7 25.8-7.6 37.3-4.5 10.5-18.4 9.8-24.9 .4-3.8-5.5-7.8-10.8-12-16-3.5-4.4-4.5-10.2-3.8-15.8 .2-1.9 .4-3.9 .4-5.9 0-26.1-21.2-47.2-47.2-47.2-4.9 0-9.7 .8-14.2 2.2zM32.5 132.9c-6.5 9.4-20.5 10.1-24.9-.4-4.9-11.5-7.6-24.1-7.6-37.3 0-52.6 42.6-95.2 95.2-95.2 19.3 0 37.3 5.8 52.3 15.7 9.6 6.3 6.3 19.9-4.1 24.6-6.1 2.8-12 5.7-17.8 8.9-4.9 2.7-10.9 2.6-16.2 .9-4.5-1.4-9.2-2.2-14.2-2.2-26.1 0-47.2 21.2-47.2 47.2 0 2 .1 4 .4 5.9 .7 5.6-.3 11.4-3.8 15.8-4.2 5.2-8.2 10.5-12 16zM432 288a176 176 0 1 0 -352 0 176 176 0 1 0 352 0zM396.5 462.5C358.1 493.4 309.2 512 256 512s-102.1-18.6-140.5-49.5L73 505c-9.4 9.4-24.6 9.4-33.9 0s-9.4-24.6 0-33.9l42.5-42.5C50.6 390.1 32 341.2 32 288 32 164.3 132.3 64 256 64S480 164.3 480 288c0 53.2-18.6 102.1-49.5 140.5L473 471c9.4 9.4 9.4 24.6 0 33.9s-24.6 9.4-33.9 0l-42.5-42.5zM280 184l0 94.1 41 41c9.4 9.4 9.4 24.6 0 33.9s-24.6 9.4-33.9 0l-48-48c-4.5-4.5-7-10.6-7-17l0-104c0-13.3 10.7-24 24-24s24 10.7 24 24z';
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path fill={color} d={d} {...trim(thin && !filled, 23)} />
    </Svg>
  );
}

/**
 * The tasks glyph: a clipboard. Inactive is an outlined board with a solid
 * clip; active is the same board filled in. It is drawn here in the rounded,
 * heavy-lined manner of Font Awesome's "Jelly" clipboard rather than copied
 * from it: Jelly is a Font Awesome Pro+ pack, so its path data is not
 * something this project can fetch or ship without the owner's kit. Swap
 * the three paths below for the kit's own if that is ever added.
 */
export function TasksIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const board =
    'M148 96H364A76 76 0 0 1 440 172V412A76 76 0 0 1 364 488H148A76 76 0 0 1 72 412V172A76 76 0 0 1 148 96Z';
  // A bite out of the board's top edge, a little larger than the clip, so
  // the filled board and the clip sitting in it stay two distinct shapes.
  const notch = 'M156 96H356A60 52 0 0 1 296 148H216A60 52 0 0 1 156 96Z';
  const clip =
    'M216 28H296A44 44 0 0 1 340 72V88A44 44 0 0 1 296 132H216A44 44 0 0 1 172 88V72A44 44 0 0 1 216 28Z';
  const clipHole = 'M238 70a18 18 0 1 0 36 0a18 18 0 1 0 -36 0Z';
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      {filled ? (
        <Path fill={color} fillRule="evenodd" d={board + notch} />
      ) : (
        <Path fill="none" stroke={color} strokeWidth={thin ? 22 : 40} strokeLinejoin="round" d={board} />
      )}
      <Path fill={color} fillRule="evenodd" d={clip + clipHole} />
    </Svg>
  );
}

/** The notes glyph, Font Awesome's "note-sticky" mark — a true matched
 *  regular (outline, inactive tab) / solid (filled, active tab) pair, used
 *  in place of the ✎ "lower left pencil" glyph, which renders as a tiny,
 *  inconsistent mark across system fonts at these sizes. */
export function NotesIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const d = filled
    ? 'M64 480c-35.3 0-64-28.7-64-64L0 96C0 60.7 28.7 32 64 32l320 0c35.3 0 64 28.7 64 64l0 213.5c0 17-6.7 33.3-18.7 45.3L322.7 461.3c-12 12-28.3 18.7-45.3 18.7L64 480zM389.5 304L296 304c-13.3 0-24 10.7-24 24l0 93.5 117.5-117.5z'
    : 'M240 432L64 432c-8.8 0-16-7.2-16-16L48 96c0-8.8 7.2-16 16-16l320 0c8.8 0 16 7.2 16 16l0 176-88 0c-39.8 0-72 32.2-72 72l0 88zM380.1 320L288 412.1 288 344c0-13.3 10.7-24 24-24l68.1 0zM0 416c0 35.3 28.7 64 64 64l197.5 0c17 0 33.3-6.7 45.3-18.7L429.3 338.7c12-12 18.7-28.3 18.7-45.3L448 96c0-35.3-28.7-64-64-64L64 32C28.7 32 0 60.7 0 96L0 416z';
  return (
    <Svg width={size} height={size} viewBox="0 0 448 512">
      <Path fill={color} d={d} {...trim(thin && !filled, 23)} />
    </Svg>
  );
}

/** The events glyph, Font Awesome's "calendar" mark — a true matched regular
 *  (outline, inactive tab) / solid (filled, active tab) pair, used in place
 *  of the ▦ "square with four corners" glyph, which reads as a generic grid
 *  rather than a calendar/schedule mark at these sizes. */
export function EventsIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const d = filled
    ? 'M128 0C110.3 0 96 14.3 96 32l0 32-32 0C28.7 64 0 92.7 0 128l0 48 448 0 0-48c0-35.3-28.7-64-64-64l-32 0 0-32c0-17.7-14.3-32-32-32s-32 14.3-32 32l0 32-128 0 0-32c0-17.7-14.3-32-32-32zM0 224L0 416c0 35.3 28.7 64 64 64l320 0c35.3 0 64-28.7 64-64l0-192-448 0z'
    : 'M120 0c13.3 0 24 10.7 24 24l0 40 160 0 0-40c0-13.3 10.7-24 24-24s24 10.7 24 24l0 40 32 0c35.3 0 64 28.7 64 64l0 288c0 35.3-28.7 64-64 64L64 480c-35.3 0-64-28.7-64-64L0 128C0 92.7 28.7 64 64 64l32 0 0-40c0-13.3 10.7-24 24-24zm0 112l-56 0c-8.8 0-16 7.2-16 16l0 48 352 0 0-48c0-8.8-7.2-16-16-16l-264 0zM48 224l0 192c0 8.8 7.2 16 16 16l320 0c8.8 0 16-7.2 16-16l0-192-352 0z';
  return (
    <Svg width={size} height={size} viewBox="0 0 448 512">
      <Path fill={color} d={d} {...trim(thin && !filled, 23)} />
    </Svg>
  );
}

/** The documents glyph, Font Awesome's "folder" mark — a true matched
 *  regular (outline, inactive tab) / solid (filled, active tab) pair, used
 *  in place of the ▤ "square with horizontal fill" glyph, which reads as a
 *  generic grid rather than a file/document mark at these sizes. */
export function DocumentsIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const d = filled
    ? 'M64 448l384 0c35.3 0 64-28.7 64-64l0-240c0-35.3-28.7-64-64-64L298.7 80c-6.9 0-13.7-2.2-19.2-6.4L241.1 44.8C230 36.5 216.5 32 202.7 32L64 32C28.7 32 0 60.7 0 96L0 384c0 35.3 28.7 64 64 64z'
    : 'M64 400l384 0c8.8 0 16-7.2 16-16l0-240c0-8.8-7.2-16-16-16l-149.3 0c-17.3 0-34.2-5.6-48-16L212.3 83.2c-2.8-2.1-6.1-3.2-9.6-3.2L64 80c-8.8 0-16 7.2-16 16l0 288c0 8.8 7.2 16 16 16zm384 48L64 448c-35.3 0-64-28.7-64-64L0 96C0 60.7 28.7 32 64 32l138.7 0c13.8 0 27.3 4.5 38.4 12.8l38.4 28.8c5.5 4.2 12.3 6.4 19.2 6.4L448 80c35.3 0 64 28.7 64 64l0 240c0 35.3-28.7 64-64 64z';
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path fill={color} d={d} {...trim(thin && !filled, 23)} />
    </Svg>
  );
}

/** The settings glyph, Font Awesome's solid "gear" mark. Font Awesome's Free
 *  tier doesn't include a "regular" (outline) style for this glyph (only Pro
 *  does), so the inactive tab falls back to a plain stroked outline of the
 *  same solid path rather than a true matched outline design — the same
 *  approach used for PhoneIcon. Used in place of the ⚙ emoji, which renders
 *  inconsistently (or in full colour) across system fonts. */
export function GearIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const d =
    'M195.1 9.5C198.1-5.3 211.2-16 226.4-16l59.8 0c15.2 0 28.3 10.7 31.3 25.5L332 79.5c14.1 6 27.3 13.7 39.3 22.8l67.8-22.5c14.4-4.8 30.2 1.2 37.8 14.4l29.9 51.8c7.6 13.2 4.9 29.8-6.5 39.9L447 233.3c.9 7.4 1.3 15 1.3 22.7s-.5 15.3-1.3 22.7l53.4 47.5c11.4 10.1 14 26.8 6.5 39.9l-29.9 51.8c-7.6 13.1-23.4 19.2-37.8 14.4l-67.8-22.5c-12.1 9.1-25.3 16.7-39.3 22.8l-14.4 69.9c-3.1 14.9-16.2 25.5-31.3 25.5l-59.8 0c-15.2 0-28.3-10.7-31.3-25.5l-14.4-69.9c-14.1-6-27.2-13.7-39.3-22.8L73.5 432.3c-14.4 4.8-30.2-1.2-37.8-14.4L5.8 366.1c-7.6-13.2-4.9-29.8 6.5-39.9l53.4-47.5c-.9-7.4-1.3-15-1.3-22.7s.5-15.3 1.3-22.7L12.3 185.8c-11.4-10.1-14-26.8-6.5-39.9L35.7 94.1c7.6-13.2 23.4-19.2 37.8-14.4l67.8 22.5c12.1-9.1 25.3-16.7 39.3-22.8L195.1 9.5zM256.3 336a80 80 0 1 0 -.6-160 80 80 0 1 0 .6 160z';
  // Padded for the same reason as PhoneIcon: the outline is centred on the
  // path's edge, and this path already runs slightly past a 512 box.
  return (
    <Svg width={size} height={size} viewBox="-40 -40 592 592">
      <Path
        fill={filled ? color : 'none'}
        stroke={filled ? 'none' : color}
        strokeWidth={filled ? 0 : thin ? 22 : 40}
        strokeLinejoin="round"
        d={d}
      />
    </Svg>
  );
}

/** The assistant glyph: "AI" in a circle, drawn for this app. Outline
 *  when the tab is idle, solid with the letters cut in white when it is open.
 *  The thin line is the same weight on screen as the Reminders outline. */
export function AssistantIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const line = thin ? 1.2 : 1.6;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={11.2} fill={filled ? color : 'none'} stroke={color} strokeWidth={line} />
      {/* A with its crossbar, then I. */}
      <Path
        fill="none"
        stroke={filled ? colors.surface : color}
        strokeWidth={filled ? 1.7 : line}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.500 16 9.900 7.500l3.400 8.500M16.900 7.500v8.500"
      />
    </Svg>
  );
}

/** The billing glyph, Font Awesome's "credit-card" mark — a true matched
 *  regular (outline, inactive tab) / solid (filled, active tab) pair, used
 *  in place of the ◈ "white diamond containing black small diamond" glyph. */
export function BillingIcon({
  size = 22,
  color = colors.textOnDark,
  filled = true,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const d = filled
    ? 'M0 128l0 32 512 0 0-32c0-35.3-28.7-64-64-64L64 64C28.7 64 0 92.7 0 128zm0 80L0 384c0 35.3 28.7 64 64 64l384 0c35.3 0 64-28.7 64-64l0-176-512 0zM64 360c0-13.3 10.7-24 24-24l48 0c13.3 0 24 10.7 24 24s-10.7 24-24 24l-48 0c-13.3 0-24-10.7-24-24zm144 0c0-13.3 10.7-24 24-24l64 0c13.3 0 24 10.7 24 24s-10.7 24-24 24l-64 0c-13.3 0-24-10.7-24-24z'
    : 'M448 112c8.8 0 16 7.2 16 16l0 32-416 0 0-32c0-8.8 7.2-16 16-16l384 0zm16 112l0 160c0 8.8-7.2 16-16 16L64 400c-8.8 0-16-7.2-16-16l0-160 416 0zM64 64C28.7 64 0 92.7 0 128L0 384c0 35.3 28.7 64 64 64l384 0c35.3 0 64-28.7 64-64l0-256c0-35.3-28.7-64-64-64L64 64zM80 344c0 13.3 10.7 24 24 24l48 0c13.3 0 24-10.7 24-24s-10.7-24-24-24l-48 0c-13.3 0-24 10.7-24 24zm144 0c0 13.3 10.7 24 24 24l64 0c13.3 0 24-10.7 24-24s-10.7-24-24-24l-64 0c-13.3 0-24 10.7-24 24z';
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path fill={color} d={d} {...trim(thin && !filled, 23)} />
    </Svg>
  );
}

/**
 * The icon for one navigation entry, chosen by the entry's glyph in
 * NAV_GROUPS (app/(tabs)/_layout.tsx). The bottom bar, the desktop rail and
 * the More screen all go through this one function, so an icon changed here
 * changes everywhere at once — the More screen used to keep its own shorter
 * list and so went on showing the bare ⚙ and ◈ characters for Settings and
 * Billing after their icons had been drawn.
 */
/** A journal: a bound book with a ribbon and ruled lines. */
export function PlannerIcon({
  size = 22,
  color = colors.text,
  filled = false,
  thin = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
  thin?: boolean;
}) {
  const inside = filled ? colors.surface : color;
  const line = { stroke: inside, strokeWidth: thin ? 1.5 : 1.8, strokeLinecap: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M6 2.8h12a1.5 1.5 0 0 1 1.5 1.5v15.400a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.500-1.500V4.300A1.500 1.500 0 0 1 6 2.800z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={thin ? 1.5 : 1.8}
      />
      <Path d="M8.200 3v18M11.500 8h5M11.500 11.500h5M11.500 15h3" {...line} />
    </Svg>
  );
}

export function NavIcon({
  glyph,
  size = 21,
  color = colors.text,
  filled = false,
  thin = false,
}: {
  glyph: string;
  size?: number;
  color?: string;
  filled?: boolean;
  /** Lighter outlines, for the navigation buttons. */
  thin?: boolean;
}) {
  switch (glyph) {
    case '☎':
      return <PhoneIcon size={size} color={color} filled={filled} thin={thin} />;
    case '✆':
      return <WhatsAppIcon size={size} color={color} filled={filled} thin={thin} />;
    case '◷':
      return <RemindersIcon size={size} color={color} filled={filled} thin={thin} />;
    case '☑':
      return <TasksIcon size={size} color={color} filled={filled} thin={thin} />;
    case '✎':
      return <NotesIcon size={size} color={color} filled={filled} thin={thin} />;
    case '▦':
      return <EventsIcon size={size} color={color} filled={filled} thin={thin} />;
    case '▤':
      return <DocumentsIcon size={size} color={color} filled={filled} thin={thin} />;
    case '⚙':
      return <GearIcon size={size} color={color} filled={filled} thin={thin} />;
    case '◈':
      return <BillingIcon size={size} color={color} filled={filled} thin={thin} />;
    case '✦':
      return <AssistantIcon size={size} color={color} filled={filled} thin={thin} />;
    case '◎':
      return <CircleIcon size={size} color={color} filled={filled} thin={thin} />;
    case '◰':
      return <PlannerIcon size={size} color={color} filled={filled} thin={thin} />;
    case '⋯':
      return <MoreIcon size={size} color={color} />;
    default:
      return <Text style={{ fontSize: size - 1, fontWeight: '600', color }}>{glyph}</Text>;
  }
}

/** Two people, for the Circle tab. */
function CircleIcon({ size = 21, color = colors.text, filled = false, thin = false }: { size?: number; color?: string; filled?: boolean; thin?: boolean }) {
  const line = thin ? 1.05 : 1.8;
  const paint = filled ? { fill: color } : { fill: 'none', stroke: color, strokeWidth: line };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path {...paint} d="M9 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5z" />
      <Path {...paint} d="M2.5 20c0-3.6 2.9-5.750 6.5-5.750s6.5 2.150 6.5 5.750z" />
      <Path fill="none" stroke={color} strokeWidth={line} strokeLinecap="round" d="M15.5 4.6a3.4 3.4 0 0 1 0 6.3M18 14.700c2.1.8 3.5 2.6 3.5 5.3" />
    </Svg>
  );
}

/** Four squares, the first a little bigger, for the More tab — drawn so it does
 *  not depend on which symbol font a phone happens to have. */
export function MoreIcon({ size = 22, color = colors.text }: { size?: number; color?: string }) {
  // Four squares in a grid, the first one a little bigger than the rest.
  const gap = size * 0.1;
  const big = size * 0.5;
  const small = size * 0.36;
  const square = (side: number) => ({ width: side, height: side, borderRadius: side * 0.22, backgroundColor: color });
  // Each row and column is as wide as the big square or a small one, so the
  // squares facing each other across the gap stay centred on one another.
  const cell = (width: number, height: number) => ({ width, height, alignItems: 'center' as const, justifyContent: 'center' as const });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', gap }}>
      <View style={{ flexDirection: 'row', gap }}>
        <View style={cell(big, big)}>
          <View style={square(big)} />
        </View>
        <View style={cell(small, big)}>
          <View style={square(small)} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap }}>
        <View style={cell(big, small)}>
          <View style={square(small)} />
        </View>
        <View style={cell(small, small)}>
          <View style={square(small)} />
        </View>
      </View>
    </View>
  );
}

/**
 * A two-or-three way switch between views of one screen (Chat / Task
 * history, Logs / Contacts): a pale pill track with the chosen option lifted
 * onto white. It sits centred in the header in place of a page title.
 */
export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
}: {
  /** With `icon`, the segment shows that glyph (and `count`, if given) and
   *  `label` is only read aloud. */
  options: { value: T; label: string; icon?: keyof typeof FontAwesome5.glyphMap; count?: number }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.count == null ? option.label : `${option.label} (${option.count})`}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, option.icon ? styles.segmentIcon : null, active && styles.segmentActive]}
          >
            {option.icon ? (
              <>
                <FontAwesome5 name={option.icon} solid size={16} color={active ? colors.text : colors.textMuted} />
                {option.count == null ? null : (
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.count}</Text>
                )}
              </>
            ) : (
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.label}</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A plain "add" cross, drawn rather than set as the "+" character — the
 *  glyph's arms are short relative to its own box in most system fonts, so
 *  at the sizes these FABs use it reads as a stubby little mark rather than
 *  a clean add icon. Two long, thin rounded bars give it the proportions a
 *  Material/iOS "add" icon has instead. */
export function PlusIcon({
  size = 22,
  color = colors.textOnDark,
  strokeFactor = 0.09,
}: {
  size?: number;
  color?: string;
  /** Bar thickness as a fraction of `size` — lower reads thinner/lighter.
   *  Defaults to the original weight used by every solid FAB "+"; pass a
   *  smaller value for a plain icon-button use (no filled circle behind
   *  it), where the default weight reads as too heavy. */
  strokeFactor?: number;
}) {
  const len = size * 0.62;
  const stroke = Math.max(1.5, size * strokeFactor);
  const bar: ViewStyle = { position: 'absolute', backgroundColor: color, borderRadius: stroke / 2 };
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={[bar, { width: len, height: stroke }]} />
      <View style={[bar, { width: stroke, height: len }]} />
    </View>
  );
}

/** Font Awesome's solid "file-pdf" mark (`fas file-pdf`, v7.3.1, viewBox
 *  0 0 576 512), for a document the app has identified as a PDF — drawn from
 *  the same official path data `byPrefixAndName.fas['file-pdf']` would give,
 *  rather than pulling in the Font Awesome React package for one glyph. */
export function FilePdfIcon({ size = 22, color = colors.textMuted }: { size?: number; color?: string }) {
  const d =
    'M96 0C60.7 0 32 28.7 32 64l0 384c0 35.3 28.7 64 64 64l80 0 0-112c0-35.3 28.7-64 64-64l176 0 0-165.5c0-17-6.7-33.3-18.7-45.3L290.7 18.7C278.7 6.7 262.5 0 245.5 0L96 0zM357.5 176L264 176c-13.3 0-24-10.7-24-24L240 58.5 357.5 176zM240 380c-11 0-20 9-20 20l0 128c0 11 9 20 20 20s20-9 20-20l0-28 12 0c33.1 0 60-26.9 60-60s-26.9-60-60-60l-32 0zm32 80l-12 0 0-40 12 0c11 0 20 9 20 20s-9 20-20 20zm96-80c-11 0-20 9-20 20l0 128c0 11 9 20 20 20l32 0c28.7 0 52-23.3 52-52l0-64c0-28.7-23.3-52-52-52l-32 0zm20 128l0-88 12 0c6.6 0 12 5.4 12 12l0 64c0 6.6-5.4 12-12 12l-12 0zm88-108l0 128c0 11 9 20 20 20s20-9 20-20l0-44 28 0c11 0 20-9 20-20s-9-20-20-20l-28 0 0-24 28 0c11 0 20-9 20-20s-9-20-20-20l-48 0c-11 0-20 9-20 20z';
  return (
    <Svg width={size} height={size} viewBox="0 0 576 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

/** Font Awesome's solid "file-word" mark (`fas file-word`, v7.3.1, viewBox
 *  0 0 384 512) — the public Free-tier glyph. The "Sharp Solid" style asked
 *  for (`fass file-word`) is a Font Awesome Pro package with no public npm
 *  registry access from here, so this uses the Free Solid version of the
 *  same glyph instead; the two styles share the same silhouette, just with
 *  Sharp's squared-off corners. */
export function FileWordIcon({ size = 22, color = colors.textMuted }: { size?: number; color?: string }) {
  const d =
    'M0 64C0 28.7 28.7 0 64 0L213.5 0c17 0 33.3 6.7 45.3 18.7L365.3 125.3c12 12 18.7 28.3 18.7 45.3L384 448c0 35.3-28.7 64-64 64L64 512c-35.3 0-64-28.7-64-64L0 64zm208-5.5l0 93.5c0 13.3 10.7 24 24 24L325.5 176 208 58.5zM135.4 274.8c-2.9-12.9-15.7-21.1-28.6-18.2s-21.1 15.7-18.2 28.6l32 144c2.3 10.5 11.4 18.2 22.2 18.8s20.6-6.1 24-16.4l25.2-75.7 25.2 75.7c3.4 10.2 13.2 16.9 24 16.4s19.9-8.2 22.2-18.8l32-144c2.9-12.9-5.3-25.8-18.2-28.6s-25.8 5.3-28.6 18.2l-13.2 59.4-20.6-61.8c-3.3-9.8-12.4-16.4-22.8-16.4s-19.5 6.6-22.8 16.4l-20.6 61.8-13.2-59.4z';
  return (
    <Svg width={size} height={size} viewBox="0 0 384 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

/** Font Awesome's solid "file-excel" mark (`fas file-excel`, v7.3.1, viewBox
 *  0 0 384 512), drawn from the same official path data
 *  `byPrefixAndName.fas['file-excel']` would give. */
export function FileExcelIcon({ size = 22, color = colors.textMuted }: { size?: number; color?: string }) {
  const d =
    'M0 64C0 28.7 28.7 0 64 0L213.5 0c17 0 33.3 6.7 45.3 18.7L365.3 125.3c12 12 18.7 28.3 18.7 45.3L384 448c0 35.3-28.7 64-64 64L64 512c-35.3 0-64-28.7-64-64L0 64zm208-5.5l0 93.5c0 13.3 10.7 24 24 24L325.5 176 208 58.5zM164 266.7c-7.4-11-22.3-14-33.3-6.7s-14 22.3-6.7 33.3L163.2 352 124 410.7c-7.4 11-4.4 25.9 6.7 33.3s25.9 4.4 33.3-6.7l28-42 28 42c7.4 11 22.3 14 33.3 6.7s14-22.3 6.7-33.3L220.8 352 260 293.3c7.4-11 4.4-25.9-6.7-33.3s-25.9-4.4-33.3 6.7l-28 42-28-42z';
  return (
    <Svg width={size} height={size} viewBox="0 0 384 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

/** Font Awesome's solid "image" mark (`fas image`, v7.3.1, viewBox 0 0 448
 *  512). The style prefix asked for ("fausb") doesn't match any real Font
 *  Awesome style (solid/regular/light/thin/duotone/sharp, or their brands
 *  set), so this uses the Free Solid "image" glyph to match the other
 *  file-type icons in this tile row. */
export function FileImageIcon({ size = 22, color = colors.textMuted }: { size?: number; color?: string }) {
  const d =
    'M64 32C28.7 32 0 60.7 0 96L0 416c0 35.3 28.7 64 64 64l320 0c35.3 0 64-28.7 64-64l0-320c0-35.3-28.7-64-64-64L64 32zm64 80a48 48 0 1 1 0 96 48 48 0 1 1 0-96zM272 224c8.4 0 16.1 4.4 20.5 11.5l88 144c4.5 7.4 4.7 16.7 .5 24.3S368.7 416 360 416L88 416c-8.9 0-17.2-5-21.3-12.9s-3.5-17.5 1.6-24.8l56-80c4.5-6.4 11.8-10.2 19.7-10.2s15.2 3.8 19.7 10.2l26.4 37.8 61.4-100.5c4.4-7.1 12.1-11.5 20.5-11.5z';
  return (
    <Svg width={size} height={size} viewBox="0 0 448 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

/** A simple rounded chat-bubble glyph for "new message" actions — a generic
 *  messaging pictogram (rounded body + a small tail), not any particular
 *  app's mark, drawn from Views for the same reason as PhoneIcon: the ✉
 *  envelope emoji it replaces renders in full colour on Android regardless
 *  of the color requested. */
export function MessageIcon({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  const bodyW = size * 0.78;
  const bodyH = size * 0.5;
  const bodyTop = size * 0.19;
  const bodyLeft = (size - bodyW) / 2;
  const t = size * 0.17;
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: 'absolute',
          top: bodyTop,
          left: bodyLeft,
          width: bodyW,
          height: bodyH,
          borderRadius: bodyH * 0.44,
          backgroundColor: color,
        }}
      />
      {/* Tail: a small downward triangle (the classic border trick — a
          zero-size box with one colored edge and two transparent ones),
          tucked under the body's bottom-left so the bubble reads clearly. */}
      <View
        style={{
          position: 'absolute',
          top: bodyTop + bodyH - t * 0.5,
          left: bodyLeft + bodyW * 0.16,
          width: 0,
          height: 0,
          borderLeftWidth: t * 0.6,
          borderLeftColor: 'transparent',
          borderRightWidth: t * 0.6,
          borderRightColor: 'transparent',
          borderTopWidth: t,
          borderTopColor: color,
          transform: [{ rotate: '20deg' }],
        }}
      />
    </View>
  );
}

/** A small pushpin glyph for "pin this note" — a filled head for pinned,
 *  an outline ring for unpinned, each drawn from plain shapes (a circle and
 *  a short stem) rather than an icon-font path, the same way MessageIcon's
 *  bubble above is built. */
export function PinIcon({
  size = 20,
  color = colors.textMuted,
  filled = false,
}: {
  size?: number;
  color?: string;
  filled?: boolean;
}) {
  const headSize = size * 0.56;
  const strokeWidth = Math.max(1.5, size * 0.09);
  return (
    <View style={{ width: size, height: size, alignItems: 'center' }}>
      <View
        style={{
          width: headSize,
          height: headSize,
          borderRadius: headSize / 2,
          backgroundColor: filled ? color : 'transparent',
          borderWidth: filled ? 0 : strokeWidth,
          borderColor: color,
        }}
      />
      <View style={{ width: strokeWidth, height: size * 0.38, backgroundColor: color, marginTop: -1 }} />
    </View>
  );
}

/** A row of small stat tiles — a count and its label, e.g. "128 Processed". */
export function StatStrip({ stats }: { stats: { value: string | number; label: string }[] }) {
  return (
    <View style={styles.statStrip}>
      {stats.map((s) => (
        <View key={s.label} style={styles.statTile}>
          <Text style={styles.statValue}>{s.value}</Text>
          <Text style={styles.statLabel}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.errorNote}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
    </View>
  );
}

/** A single pulsing opacity value shared by every skeleton block on a
 *  screen, so they all breathe in sync — one Animated loop per loading
 *  screen rather than one per block. */
function useSkeletonPulse() {
  const opacity = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return opacity;
}

/** One shimmering placeholder shape — a stand-in for an avatar, an icon, or
 *  a line of text, depending on `style`. */
function SkeletonBlock({ opacity, style }: { opacity: Animated.Value; style: StyleProp<ViewStyle> }) {
  return <Animated.View style={[styles.skeletonBlock, style, { opacity }]} />;
}

/** One row of a skeleton list: a round avatar placeholder beside two lines
 *  of text placeholders — the shape most of this app's lists share
 *  (calls, documents, notes, reminders, tasks, conversations), so one
 *  generic row stands in for all of them while their real content loads. */
function SkeletonRow({ opacity }: { opacity: Animated.Value }) {
  return (
    <View style={styles.skeletonRow}>
      <SkeletonBlock opacity={opacity} style={styles.skeletonAvatar} />
      <View style={styles.skeletonLines}>
        <SkeletonBlock opacity={opacity} style={[styles.skeletonLine, { width: '70%' }]} />
        <SkeletonBlock opacity={opacity} style={[styles.skeletonLine, { width: '42%' }]} />
      </View>
    </View>
  );
}

const SKELETON_ROW_COUNT = 6;

/** The loading state for every list-shaped screen in the app. `label` is
 *  kept only as an accessibility label (read to a screen reader, never
 *  shown) — a shimmering placeholder list reads as "content is coming" on
 *  its own, the way it does in most other apps' own loading screens,
 *  without needing a caption to say so. */
export function Loading({ label }: { label?: string }) {
  const opacity = useSkeletonPulse();
  return (
    <View style={styles.loading} accessibilityLabel={label} accessibilityLiveRegion="polite">
      {Array.from({ length: SKELETON_ROW_COUNT }).map((_, i) => (
        <SkeletonRow key={i} opacity={opacity} />
      ))}
    </View>
  );
}

/**
 * A confirmation/form dialog, centered over a dimmed backdrop. Named Dialog
 * (not Modal) to keep it distinct from React Native's own `Modal`, which
 * this wraps — `visible`/`onClose` mirror that primitive's own shape, so a
 * caller already familiar with it needs nothing new. Tapping the backdrop
 * dismisses; tapping the card itself does not (the inner Pressable exists
 * only to swallow that bubbled press).
 */
export function Dialog({
  visible,
  onClose,
  title,
  children,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <RNModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* The dimmed backdrop is a sibling lying behind the card, not a
          Pressable wrapped around it. Wrapped around, every touch that began
          inside the card was first claimed by that outer Pressable, and on
          Android a scrolling child (the time wheels in "New reminder") then
          never got the drag, so it could not be scrolled at all. As a
          sibling the backdrop only ever sees touches that land outside the
          card, which is also exactly when it should close the dialog. */}
      <View style={styles.dialogBackdrop}>
        <Pressable accessibilityLabel="Close dialog" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.dialogCard}>
          {title ? <H2>{title}</H2> : null}
          <View style={styles.dialogBody}>{children}</View>
          {actions ? <View style={styles.dialogActions}>{actions}</View> : null}
        </View>
      </View>
    </RNModal>
  );
}

/** A trail of ancestor section/page names — desktop screen headers only; phone headers stay on the tab title alone. */
export function Breadcrumb({ items }: { items: { label: string; onPress?: () => void }[] }) {
  return (
    <View style={styles.breadcrumb}>
      {items.map((item, i) => (
        <React.Fragment key={item.label}>
          {i > 0 ? <Text style={styles.breadcrumbSep}>/</Text> : null}
          {item.onPress ? (
            <Pressable onPress={item.onPress}>
              <Text style={styles.breadcrumbLink}>{item.label}</Text>
            </Pressable>
          ) : (
            <Text style={styles.breadcrumbCurrent}>{item.label}</Text>
          )}
        </React.Fragment>
      ))}
    </View>
  );
}

/** Desktop page header: optional breadcrumb trail, the page title, and a right-aligned actions slot. */
export function PageHeader({
  title,
  breadcrumb,
  actions,
}: {
  title: string;
  breadcrumb?: { label: string; onPress?: () => void }[];
  actions?: React.ReactNode;
}) {
  return (
    <View style={styles.pageHeader}>
      <View style={styles.pageHeaderText}>
        {breadcrumb ? <Breadcrumb items={breadcrumb} /> : null}
        <H1>{title}</H1>
      </View>
      {actions ? <View style={styles.pageHeaderActions}>{actions}</View> : null}
    </View>
  );
}

/** A small heading above a related group of sidebar nav items, e.g. "Communication" over Calls/WhatsApp. */
export function SidebarSectionLabel({ children, large }: { children: React.ReactNode; large?: boolean }) {
  return <Text style={[styles.sidebarSectionLabel, large && styles.sidebarSectionLabelLarge]}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: spacing.md,
    ...edge,
  },
  h1: { ...type.h1, color: colors.text, marginBottom: spacing.sm },
  h2: { ...type.h2, color: colors.text, marginBottom: spacing.sm },
  body: { ...type.body, color: colors.text },
  muted: { color: colors.textMuted },
  label: { ...type.label, color: colors.textMuted },
  field: { marginBottom: spacing.md, gap: spacing.xs },
  input: {
    ...edge,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    ...type.body,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  button: {
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 34,
    minWidth: 88,
    // Actions sit on the right edge of whatever contains them.
    alignSelf: 'flex-end',
  },
  buttonSmall: {
    minHeight: 30,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    minWidth: 72,
  },
  buttonPrimary: { backgroundColor: colors.blue500, ...shadow.lifted },
  buttonSecondary: { backgroundColor: colors.blue100 },
  buttonGhost: { backgroundColor: colors.surface, ...edge },
  buttonDanger: { backgroundColor: colors.danger },
  buttonLink: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    minHeight: 0,
    paddingVertical: spacing.sm,
    paddingHorizontal: 0,
    // Compact sizing sets alignSelf: 'flex-start'; a link should instead sit
    // wherever its container puts it, so the caller can align it.
    minWidth: 0,
    alignSelf: 'auto',
  },
  buttonPressed: { opacity: 0.85 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { ...type.h3, color: colors.textOnDark },
  buttonTextSmall: { ...type.small, fontWeight: '600' },
  buttonTextLink: { color: colors.blue500 },
  buttonTextLinkDanger: { color: colors.dangerText },
  buttonTextDark: { color: colors.text },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    ...edge,
  },
  dot: {
    width: 6,
    height: 6,
    transform: [{ rotate: '45deg' }],
  },
  dotNeutral: { backgroundColor: colors.textMuted },
  dotGood: { backgroundColor: colors.success },
  dotWarn: { backgroundColor: colors.warning },
  dotBad: { backgroundColor: colors.danger },
  pillText: { ...type.label, color: colors.text },
  pillTextMuted: { ...type.label, color: colors.textMuted },
  errorNote: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: { ...type.small, color: colors.dangerText },
  empty: { paddingVertical: spacing.xxl, alignItems: 'center', gap: spacing.xs },
  emptyTitle: { ...type.h3, color: colors.text },
  emptyHint: { ...type.small, color: colors.textMuted, textAlign: 'center' },
  loading: { paddingVertical: spacing.lg },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  skeletonBlock: { backgroundColor: colors.surfaceRaised, borderRadius: radius.md },
  skeletonAvatar: { width: 44, height: 44, borderRadius: radius.pill },
  skeletonLines: { flex: 1, gap: spacing.sm },
  skeletonLine: { height: 12, borderRadius: radius.sm },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileGlyph: { fontSize: 17 },
  statStrip: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  statTile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    ...edge,
  },
  statValue: { ...type.h2, color: colors.text, marginBottom: 2 },
  statLabel: { ...type.small, color: colors.textMuted, fontSize: 10.5 },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(28, 35, 51, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  dialogCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 420,
    ...edge,
  },
  dialogBody: { marginTop: spacing.xs },
  dialogActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'flex-end',
    marginTop: spacing.lg,
  },
  breadcrumb: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  breadcrumbLink: { ...type.small, color: colors.blue500 },
  breadcrumbCurrent: { ...type.small, color: colors.textMuted },
  breadcrumbSep: { ...type.small, color: colors.textMuted },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  pageHeaderText: { gap: 2 },
  pageHeaderActions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    padding: 3,
  },
  segment: { paddingVertical: 7, paddingHorizontal: spacing.lg, borderRadius: radius.pill },
  segmentIcon: { flexDirection: 'row', gap: 6, minWidth: 52, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: colors.surface, ...shadow.tiny },
  segmentText: { ...type.body, color: colors.textMuted, fontWeight: '600' },
  segmentTextActive: { color: colors.text },
  sidebarSectionLabel: {
    ...type.label,
    color: colors.textMuted,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
    marginLeft: spacing.sm,
  },
  // Section headings on the More and Settings screens.
  sidebarSectionLabelLarge: { fontSize: 14, lineHeight: 19 },
});
