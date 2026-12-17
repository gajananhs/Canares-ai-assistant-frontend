import React from 'react';
import {
  ActivityIndicator,
  Modal as RNModal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { colors, edge, radius, shadow, spacing, type } from '../theme';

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

/** A phone-handset glyph, vector-traced (via potrace) from the caller-icon
 *  artwork supplied for this app, so the silhouette matches that artwork
 *  exactly. Drawn as one SVG path (fill color follows the `color` prop)
 *  rather than the ☎ emoji, which renders as a full-colour cartoon phone
 *  on Android's default font (Samsung's One UI especially) no matter what
 *  color is requested. react-native-svg ships inside Expo Go itself, so
 *  unlike a custom native module this doesn't need a dev client to run. */
export function PhoneIcon({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <G transform="translate(0, 1024) scale(0.1, -0.1)">
        <Path
          fill={color}
          d="M2070 9906 c-36 -8 -234 -76 -440 -151 -659 -241 -677 -249 -792 -366 -142 -145 -208 -335 -194 -559 42 -650 278 -1514 631 -2310 309 -697 759 -1445 1243 -2065 1102 -1412 2519 -2532 4012 -3173 677 -290 1387 -488 1987 -552 232 -25 419 34 579 183 117 109 143 161 319 632 206 550 213 573 226 662 20 145 -16 315 -97 453 -46 80 -159 194 -239 242 -33 20 -518 219 -1077 443 -1107 442 -1105 442 -1268 431 -106 -7 -185 -27 -277 -71 -95 -44 -139 -76 -248 -175 -342 -313 -783 -427 -1160 -298 -148 51 -254 119 -529 342 -532 430 -976 895 -1400 1465 -135 183 -187 266 -227 366 -87 219 -92 493 -13 730 58 175 168 356 299 494 96 102 136 158 180 254 62 135 80 295 50 443 -9 41 -83 253 -164 472 -82 218 -255 683 -386 1032 -130 349 -250 663 -266 697 -37 77 -113 173 -182 231 -59 49 -208 124 -279 141 -79 19 -217 22 -288 7z"
        />
      </G>
    </Svg>
  );
}

/** The WhatsApp glyph (Font Awesome's solid "Whatsapp" brand mark), used in
 *  place of the ✆ "telephone location sign" glyph, which some Android fonts
 *  render as a full-colour emoji regardless of the color requested here.
 *
 *  The source artwork is a thin ring (two opposite-wound circle outlines)
 *  plus a solid phone-receiver glyph — filling the combined path as-is only
 *  fills that thin ring "surface", leaving the circle's interior empty.
 *  When `filled` (the active tab), this instead fills the *interior* — the
 *  outer circle alone, solid — with the receiver glyph cut out of it in a
 *  contrasting color, matching the familiar solid WhatsApp badge look.
 *  When not `filled` (the inactive tab), it falls back to a plain stroked
 *  outline of the full source path (ring + receiver), the same treatment
 *  used for the other tab icons. */
export function WhatsAppIcon({
  size = 22,
  color = colors.textOnDark,
  cutoutColor = colors.surface,
  filled = true,
}: {
  size?: number;
  color?: string;
  cutoutColor?: string;
  filled?: boolean;
}) {
  const outerCircle =
    'M476.9 161.1C435 119.1 379.2 96 319.9 96C197.5 96 97.9 195.6 97.9 318C97.9 357.1 108.1 395.3 127.5 429L96 544L213.7 513.1C246.1 530.8 282.6 540.1 319.8 540.1L319.9 540.1C442.2 540.1 544 440.5 544 318.1C544 258.8 518.8 203.1 476.9 161.1z';
  const innerCircle =
    'M319.9 502.7C286.7 502.7 254.2 493.8 225.9 477L219.2 473L149.4 491.3L168 423.2L163.6 416.2C145.1 386.8 135.4 352.9 135.4 318C135.4 216.3 218.2 133.5 320 133.5C369.3 133.5 415.6 152.7 450.4 187.6C485.2 222.5 506.6 268.8 506.5 318.1C506.5 419.9 421.6 502.7 319.9 502.7z';
  const receiver =
    'M421.1 364.5C415.6 361.7 388.3 348.3 383.2 346.5C378.1 344.6 374.4 343.7 370.7 349.3C367 354.9 356.4 367.3 353.1 371.1C349.9 374.8 346.6 375.3 341.1 372.5C308.5 356.2 287.1 343.4 265.6 306.5C259.9 296.7 271.3 297.4 281.9 276.2C283.7 272.5 282.8 269.3 281.4 266.5C280 263.7 268.9 236.4 264.3 225.3C259.8 214.5 255.2 216 251.8 215.8C248.6 215.6 244.9 215.6 241.2 215.6C237.5 215.6 231.5 217 226.4 222.5C221.3 228.1 207 241.5 207 268.8C207 296.1 226.9 322.5 229.6 326.2C232.4 329.9 268.7 385.9 324.4 410C359.6 425.2 373.4 426.5 391 423.9C401.7 422.3 423.8 410.5 428.4 397.5C433 384.5 433 373.4 431.6 371.1C430.3 368.6 426.6 367.2 421.1 364.5z';
  if (filled) {
    return (
      <Svg width={size} height={size} viewBox="0 0 640 640">
        <Path fill={color} d={outerCircle} />
        <Path fill={cutoutColor} d={receiver} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 640 640">
      <Path
        fill="none"
        stroke={color}
        strokeWidth={22}
        strokeLinejoin="round"
        d={`${outerCircle}${innerCircle}${receiver}`}
      />
    </Svg>
  );
}

/** A clipboard-with-checklist glyph, vector-traced (via potrace) from the
 *  reminders-icon artwork supplied for this app, used in place of the ◷
 *  "white circle with upper right quadrant" glyph, which renders as a tiny,
 *  unclear mark in most system fonts at these sizes. */
export function RemindersIcon({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <G transform="translate(0, 1024) scale(0.1, -0.1)">
        <Path
          fill={color}
          d="M3474 9590 c-71 -10 -137 -46 -186 -98 -96 -104 -108 -218 -45 -408 20 -61 37 -114 37 -117 0 -3 -249 -7 -552 -9 l-553 -3 -56 -26 c-76 -36 -129 -86 -165 -156 l-29 -58 0 -3920 0 -3920 25 -49 c33 -65 94 -126 155 -156 l50 -25 2970 0 2970 0 43 23 c59 32 122 97 152 157 l25 50 0 3920 0 3920 -27 52 c-56 106 -130 162 -242 182 -38 7 -247 11 -573 11 -282 0 -513 3 -513 7 0 3 17 56 37 117 49 147 52 242 10 328 -47 95 -131 157 -242 177 -68 13 -3206 14 -3291 1z m2800 -641 c3 -3 -33 -129 -80 -280 -48 -151 -91 -291 -96 -311 l-10 -38 -967 0 -968 0 -96 308 c-53 170 -97 314 -97 320 0 10 258 12 1154 10 635 -2 1157 -6 1160 -9z m-2719 -860 c39 -124 81 -241 93 -260 29 -48 79 -93 132 -121 l45 -23 1295 0 c1240 0 1297 1 1332 19 59 29 123 91 148 143 12 27 52 143 89 258 l66 210 460 0 460 0 3 -3517 2 -3518 -2560 0 -2560 0 0 3513 c0 1933 3 3517 7 3520 3 4 211 6 462 5 l455 -3 71 -226z"
        />
        <Path fill={color} d="M3200 6080 l0 -320 1920 0 1920 0 0 320 0 320 -1920 0 -1920 0 0 -320z" />
        <Path fill={color} d="M3200 4480 l0 -320 1920 0 1920 0 0 320 0 320 -1920 0 -1920 0 0 -320z" />
        <Path fill={color} d="M3200 2880 l0 -320 1280 0 1280 0 0 320 0 320 -1280 0 -1280 0 0 -320z" />
      </G>
    </Svg>
  );
}

/** A clipboard-with-pencil glyph, vector-traced (via potrace) from the
 *  notes-icon artwork supplied for this app, used in place of the ✎
 *  "lower left pencil" glyph, which renders as a tiny, inconsistent mark
 *  across system fonts at these sizes. */
export function NotesIcon({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <G transform="translate(0, 1024) scale(0.1, -0.1)">
        <Path
          fill={color}
          d="M4734 8945 c-196 -43 -396 -186 -523 -374 -41 -60 -118 -210 -139 -270 l-11 -30 -853 -3 c-960 -4 -893 1 -1063 -82 -108 -54 -191 -119 -262 -206 -59 -73 -123 -194 -150 -285 -17 -57 -18 -206 -21 -2894 -2 -2810 -2 -2834 18 -2918 39 -163 150 -334 285 -439 66 -52 188 -113 280 -140 57 -18 186 -19 2790 -22 2473 -2 2738 -1 2810 14 249 49 456 213 564 445 78 168 72 -101 69 3069 l-3 2835 -28 80 c-90 256 -279 437 -537 517 -75 22 -75 22 -929 28 l-853 5 -37 85 c-107 249 -262 424 -463 523 -139 69 -155 71 -538 73 -262 2 -360 0 -406 -11z m513 -611 c210 -101 213 -403 4 -511 -103 -54 -214 -45 -307 26 -27 21 -60 59 -78 91 -28 49 -31 64 -31 135 0 64 5 89 24 125 78 150 239 206 388 134z m2503 -3559 l0 -2715 -2630 0 -2630 0 0 2715 0 2715 2630 0 2630 0 0 -2715z"
        />
        <Path
          fill={color}
          d="M6199 6691 c-57 -18 -82 -41 -281 -244 l-207 -212 117 -120 c65 -66 244 -249 399 -407 l281 -286 208 209 c115 115 218 226 228 247 26 49 26 126 1 174 -27 50 -567 602 -608 621 -42 21 -105 28 -138 18z"
        />
        <Path
          fill={color}
          d="M4367 4871 c-587 -598 -1079 -1103 -1092 -1121 -14 -19 -35 -59 -47 -89 -21 -53 -23 -73 -26 -358 -4 -325 -3 -332 52 -391 51 -56 57 -57 366 -54 313 4 349 10 428 69 21 15 287 282 592 593 305 311 790 805 1078 1097 l524 533 -63 67 c-156 169 -725 743 -734 742 -5 0 -490 -490 -1078 -1088z"
        />
      </G>
    </Svg>
  );
}

/** A calendar-with-checkmark glyph, vector-traced (via potrace) from the
 *  events-icon artwork supplied for this app, used in place of the ▦
 *  "square with four corners" glyph, which reads as a generic grid rather
 *  than a calendar/schedule mark at these sizes. */
export function EventsIcon({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 33330 33330">
      <G transform="translate(0, 33330) scale(1, -1)">
        <Path
          fill={color}
          d="M9565 29660 c-383 -41 -724 -311 -845 -670 -58 -172 -54 -5 -60 -2350 l-5 -2155 -22 -78 c-49 -170 -139 -324 -262 -448 -124 -124 -279 -214 -448 -261 -108 -30 -392 -33 -498 -4 -229 61 -436 202 -567 387 -61 85 -132 233 -160 334 l-23 80 -5 1085 -5 1085 -475 3 c-773 5 -1013 -18 -1400 -135 -694 -208 -1313 -691 -1694 -1322 -251 -415 -396 -883 -426 -1384 -14 -227 -14 -17115 0 -17332 48 -753 349 -1424 875 -1950 513 -514 1155 -811 1890 -874 167 -15 22280 -15 22461 -1 602 48 1168 272 1644 650 135 107 363 335 470 470 378 476 602 1042 650 1644 14 181 14 17294 -1 17461 -23 266 -64 470 -144 710 -152 456 -389 839 -730 1180 -453 453 -1034 749 -1661 845 -205 31 -413 40 -951 40 l-502 0 -4 1073 c-3 1059 -3 1073 -24 1152 -114 425 -448 716 -876 764 -326 37 -670 -108 -879 -368 -101 -126 -162 -254 -206 -431 -14 -58 -17 -286 -22 -2220 l-5 -2155 -22 -78 c-49 -170 -139 -324 -262 -448 -124 -124 -279 -214 -448 -261 -108 -30 -392 -33 -498 -4 -229 61 -436 202 -567 387 -61 85 -132 233 -160 334 l-23 80 -5 1085 -5 1085 -1997 3 -1997 2 -4 1073 c-3 1059 -3 1073 -24 1152 -114 425 -448 716 -876 764 -326 37 -670 -108 -879 -368 -101 -126 -162 -254 -206 -431 -14 -58 -17 -286 -22 -2220 l-5 -2155 -22 -78 c-49 -170 -139 -324 -262 -448 -124 -124 -279 -214 -448 -261 -108 -30 -392 -33 -498 -4 -229 61 -436 202 -567 387 -61 85 -132 233 -160 334 l-23 80 -5 1085 -5 1085 -1997 3 -1997 2 -4 1073 c-3 1059 -3 1073 -24 1152 -114 426 -448 716 -876 764 -53 6 -104 10 -114 10 -10 -1 -50 -5 -88 -9z m18095 -15995 l0 -6995 -10995 0 -10995 0 0 6995 0 6995 10995 0 10995 0 0 -6995z"
        />
        <Path
          fill={color}
          d="M21430 18611 c-124 -27 -232 -72 -340 -142 -84 -54 -167 -133 -715 -678 -2650 -2637 -4871 -4836 -4884 -4835 -9 0 -513 340 -1121 754 -656 447 -1137 768 -1185 791 -44 21 -120 51 -170 66 -84 25 -102 27 -270 27 -168 0 -186 -2 -270 -27 -184 -56 -311 -132 -441 -261 -131 -131 -216 -279 -266 -464 -29 -108 -32 -362 -4 -472 38 -151 105 -289 199 -404 92 -113 2855 -2969 2927 -3026 142 -111 294 -185 490 -238 86 -23 113 -26 290 -26 181 -1 203 1 305 27 245 62 443 176 616 354 60 61 5759 6857 5851 6977 59 76 135 239 164 351 23 86 27 120 27 245 0 125 -4 159 -27 245 -95 362 -362 630 -724 727 -112 30 -337 34 -452 9z"
        />
      </G>
    </Svg>
  );
}

/** A document-file glyph with a "DOC" tag, vector-traced (via potrace) from
 *  the documents-icon artwork supplied for this app, used in place of the ▤
 *  "square with horizontal fill" glyph, which reads as a generic grid rather
 *  than a file/document mark at these sizes. */
export function DocumentsIcon({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <G transform="translate(0, 1024) scale(0.1, -0.1)">
        <Path
          fill={color}
          d="M2485 8896 c-37 -17 -80 -62 -94 -99 -8 -20 -11 -518 -11 -1613 l0 -1584 -291 0 c-275 0 -294 -1 -324 -20 -18 -11 -38 -33 -44 -48 -8 -20 -11 -433 -9 -1545 l3 -1519 33 -29 32 -29 300 0 300 0 0 -472 c0 -280 4 -487 10 -508 13 -47 68 -99 116 -111 23 -5 1136 -9 2634 -9 l2596 0 44 22 c24 13 53 36 64 51 20 28 21 44 26 525 l5 497 300 5 c338 6 345 7 365 77 8 27 10 481 8 1540 l-3 1503 -33 32 -32 33 -305 3 -305 3 0 1058 0 1058 -29 39 c-44 61 -1127 1128 -1158 1141 -43 19 -4156 18 -4198 -1z m4027 -583 c4 -233 7 -264 26 -316 76 -207 223 -354 422 -422 83 -28 90 -29 333 -33 l247 -4 0 -969 0 -969 -2410 0 -2410 0 0 1485 0 1485 1894 0 1894 0 4 -257z m-1262 -3587 c272 -50 457 -238 515 -525 26 -129 17 -368 -18 -476 -28 -86 -79 -178 -139 -249 -54 -64 -174 -141 -271 -173 -75 -24 -96 -27 -232 -27 -135 0 -158 3 -230 27 -211 70 -355 220 -419 436 -43 147 -40 395 8 546 106 334 416 508 786 441z m1505 -1 c170 -36 300 -134 369 -278 20 -42 38 -89 39 -104 2 -26 0 -27 -108 -53 -60 -14 -122 -29 -137 -33 -25 -7 -27 -4 -43 42 -19 58 -83 135 -134 160 -125 63 -289 35 -382 -66 -77 -84 -109 -197 -109 -388 0 -254 64 -397 207 -462 64 -29 154 -35 226 -14 89 26 172 121 207 239 7 23 16 42 18 42 3 0 65 -19 138 -41 l132 -42 -10 -36 c-19 -72 -79 -181 -130 -237 -107 -117 -228 -171 -404 -181 -228 -13 -424 76 -548 250 -93 130 -129 264 -129 472 1 267 67 442 218 584 143 134 369 191 580 146z m-2930 -29 c201 -56 333 -203 396 -441 30 -111 32 -363 6 -480 -44 -190 -154 -348 -288 -414 -124 -60 -152 -63 -526 -68 l-343 -5 0 717 0 717 348 -5 c283 -3 358 -7 407 -21z m3713 -2668 l2 -378 -2410 0 -2410 0 0 380 0 380 2408 -2 2407 -3 3 -377z"
        />
        <Path fill={color} d="M3507 7643 c-4 -3 -7 -66 -7 -140 l0 -133 1150 0 1150 0 0 140 0 140 -1143 0 c-629 0 -1147 -3 -1150 -7z" />
        <Path
          fill={color}
          d="M3507 6983 c-4 -3 -7 -66 -7 -138 l0 -132 98 -6 c53 -4 784 -6 1625 -6 l1527 0 0 145 0 144 -1618 0 c-890 0 -1622 -3 -1625 -7z"
        />
        <Path fill={color} d="M3502 6183 l3 -138 1623 -3 1622 -2 0 140 0 140 -1625 0 -1626 0 3 -137z" />
        <Path
          fill={color}
          d="M4973 4471 c-64 -23 -98 -47 -146 -100 -47 -52 -64 -87 -88 -178 -24 -94 -26 -269 -4 -362 47 -198 183 -313 370 -314 242 0 385 183 385 493 0 223 -74 374 -217 445 -78 39 -219 46 -300 16z"
        />
        <Path
          fill={color}
          d="M3359 4390 c-1 -49 -2 -101 -2 -115 0 -14 1 -187 2 -385 l1 -360 133 0 c151 0 243 12 297 40 57 29 107 95 131 170 42 133 41 410 -1 524 -62 165 -170 216 -462 216 l-98 0 -1 -90z"
        />
      </G>
    </Svg>
  );
}

/** A plain "add" cross, drawn rather than set as the "+" character — the
 *  glyph's arms are short relative to its own box in most system fonts, so
 *  at the sizes these FABs use it reads as a stubby little mark rather than
 *  a clean add icon. Two long, thin rounded bars give it the proportions a
 *  Material/iOS "add" icon has instead. */
export function PlusIcon({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  const len = size * 0.62;
  const stroke = Math.max(2, size * 0.09);
  const bar: ViewStyle = { position: 'absolute', backgroundColor: color, borderRadius: stroke / 2 };
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={[bar, { width: len, height: stroke }]} />
      <View style={[bar, { width: stroke, height: len }]} />
    </View>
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

export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.blue500} />
      {label ? <Text style={styles.emptyHint}>{label}</Text> : null}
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
      {/* No accessibilityRole here: react-native-web renders a role="button"
          Pressable as an actual <button> on web, and any Dialog with Button
          children (the normal case — see Cancel/confirm actions) would then
          put real <button> elements inside this one, which browsers reject
          as invalid HTML and React warns about. The backdrop is a dismiss
          area, not a control someone tabs to, so it doesn't need the role. */}
      <Pressable accessibilityLabel="Close dialog" style={styles.dialogBackdrop} onPress={onClose}>
        <Pressable style={styles.dialogCard} onPress={(e) => e.stopPropagation()}>
          {title ? <H2>{title}</H2> : null}
          <View style={styles.dialogBody}>{children}</View>
          {actions ? <View style={styles.dialogActions}>{actions}</View> : null}
        </Pressable>
      </Pressable>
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
export function SidebarSectionLabel({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sidebarSectionLabel}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surfaceAlt },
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
  loading: { paddingVertical: spacing.xxl, alignItems: 'center', gap: spacing.sm },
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
  sidebarSectionLabel: {
    ...type.label,
    color: colors.textMuted,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
    marginLeft: spacing.sm,
  },
});
