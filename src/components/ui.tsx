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
import Svg, { G, Path, Rect } from 'react-native-svg';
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

/** The outline counterpart to PhoneIcon above — a plain stroked handset,
 *  used for the Calls tab's inactive state so it switches to the solid
 *  PhoneIcon on selection, the same outline/filled pairing as WhatsApp's. */
export function PhoneIconOutline({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.5 4.5c-1.1 0-2 .9-2 2 0 8.3 6.7 15 15 15 1.1 0 2-.9 2-2v-2.1c0-.9-.6-1.7-1.5-1.9l-2.8-.7c-.8-.2-1.6.1-2.1.7l-.9 1.1a12.4 12.4 0 0 1-5.7-5.7l1.1-.9c.6-.5.9-1.3.7-2.1l-.7-2.8C10.1 5.1 9.3 4.5 8.4 4.5H6.5Z"
      />
    </Svg>
  );
}

/** The WhatsApp outline-speech-bubble glyph (Streamline Remix's "Whatsapp
 *  Line" icon), used in place of the ✆ "telephone location sign" glyph,
 *  which some Android fonts render as a full-colour emoji regardless of the
 *  color requested here. */
export function WhatsAppIcon({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Path
        fill={color}
        d="m4.8357399999999995 12.3296 0.4831533333333333 0.2817333333333333C6.12606 13.082 7.043399999999999 13.333333333333332 8.000666666666666 13.333333333333332c2.9455333333333336 0 5.333333333333333 -2.3878 5.333333333333333 -5.333333333333333 0 -2.94552 -2.3878 -5.333333333333333 -5.333333333333333 -5.333333333333333s-5.333346666666666 2.387813333333333 -5.333346666666666 5.333333333333333c0 0.9575333333333332 0.25148666666666664 1.8752 0.7224533333333333 2.6825333333333328l0.28158666666666665 0.48266666666666663 -0.43566 1.6010666666666666 1.60004 -0.43666666666666665ZM1.3367733333333334 14.666666666666666l0.9013066666666667 -3.312333333333333C1.6632933333333333 10.369066666666665 1.3339866666666667 9.222999999999999 1.3339866666666667 8c0 -3.6818999999999997 2.9847666666666663 -6.666666666666666 6.6666799999999995 -6.666666666666666 3.6818666666666666 0 6.666666666666666 2.9847666666666663 6.666666666666666 6.666666666666666 0 3.6818666666666666 -2.9848 6.666666666666666 -6.666666666666666 6.666666666666666 -1.2226 0 -2.3683266666666665 -0.3290666666666666 -3.3534266666666666 -0.9035333333333333L1.3367733333333334 14.666666666666666ZM5.59488 4.8722199999999996c0.08925333333333332 -0.006273333333333333 0.17880666666666667 -0.007233333333333333 0.26818 -0.0028733333333333328 0.03610666666666666 0.002373333333333333 0.07203999999999999 0.006546666666666667 0.108 0.010699999999999998 0.10617333333333334 0.01226 0.22292666666666666 0.07691999999999999 0.26217999999999997 0.16591333333333333 0.19887999999999997 0.45094666666666666 0.3918533333333333 0.9044733333333334 0.5788933333333333 1.36046 0.04126666666666666 0.10066 0.016399999999999998 0.23113333333333333 -0.06213333333333333 0.35738000000000003 -0.03986666666666666 0.06473333333333334 -0.10247999999999999 0.15553333333333333 -0.1750133333333333 0.24839999999999998 -0.07539333333333333 0.09646666666666666 -0.23765999999999998 0.27386666666666665 -0.23765999999999998 0.27386666666666665s-0.06573999999999999 0.0788 -0.040959999999999996 0.17686666666666664c0.009653333333333333 0.037066666666666664 0.04044 0.09106666666666666 0.06835333333333332 0.13646666666666665 0.015459999999999998 0.02513333333333333 0.029813333333333334 0.0476 0.039126666666666664 0.06313333333333333 0.1706133333333333 0.28486666666666666 0.39995333333333327 0.5736666666666667 0.6800866666666666 0.8452 0.08026666666666665 0.0778 0.15813333333333332 0.1572 0.24186666666666667 0.23093333333333332 0.3122 0.27526666666666666 0.6654 0.5002 1.0468666666666666 0.6668l0.0034000000000000002 0.0015333333333333332c0.05633333333333333 0.024266666666666666 0.08526666666666667 0.037533333333333335 0.16773333333333332 0.07253333333333332 0.0416 0.017599999999999998 0.08413333333333334 0.032799999999999996 0.1278 0.044333333333333336 0.015799999999999998 0.004133333333333333 0.032 0.006466666666666667 0.048266666666666666 0.0076 0.1078 0.006466666666666667 0.1701333333333333 -0.06266666666666666 0.19673333333333332 -0.09446666666666666 0.48233333333333334 -0.5843333333333333 0.5264666666666666 -0.6224666666666666 0.5297999999999999 -0.6222v0.0010666666666666667c0.0634 -0.0668 0.16306666666666667 -0.09 0.252 -0.08453333333333332 0.0406 0.0024666666666666665 0.08099999999999999 0.010266666666666667 0.11793333333333333 0.027133333333333332 0.35453333333333337 0.16173333333333334 0.9341999999999999 0.414 0.9341999999999999 0.414l0.38766666666666666 0.17426666666666668c0.06493333333333333 0.03133333333333333 0.12419999999999999 0.10513333333333333 0.12706666666666666 0.17686666666666664 0.0017333333333333333 0.0446 0.006533333333333333 0.1166 -0.009399999999999999 0.24833333333333332 -0.020866666666666665 0.17246666666666666 -0.07333333333333333 0.3801333333333333 -0.12546666666666667 0.48893333333333333 -0.03666666666666667 0.07633333333333334 -0.08413333333333334 0.14406666666666665 -0.1393333333333333 0.20139999999999997 -0.07486666666666666 0.07773333333333332 -0.13046666666666668 0.12493333333333334 -0.22046666666666664 0.19199999999999998 -0.054799999999999995 0.040799999999999996 -0.0832 0.06 -0.0832 0.06 -0.09259999999999999 0.058399999999999994 -0.14479999999999998 0.08759999999999998 -0.2551333333333333 0.14633333333333332 -0.1716 0.0914 -0.36119999999999997 0.14393333333333333 -0.5553999999999999 0.1539333333333333 -0.1238 0.006333333333333333 -0.24726666666666666 0.015266666666666666 -0.37093333333333334 0.0086 -0.0054666666666666665 -0.0003333333333333333 -0.3788 -0.05766666666666666 -0.3788 -0.05766666666666666 -0.9479333333333333 -0.24933333333333332 -1.8245999999999998 -0.7163999999999999 -2.56024 -1.3641333333333332 -0.15040666666666666 -0.1324 -0.28989333333333334 -0.2756666666666666 -0.43226666666666663 -0.4174 -0.5927066666666666 -0.5900666666666666 -1.0414133333333333 -1.2263333333333333 -1.3135 -1.8282 -0.1341733333333333 -0.29679999999999995 -0.21913333333333332 -0.6146666666666667 -0.22047333333333333 -0.9417466666666666 -0.00246 -0.40462 0.13000666666666666 -0.79852 0.3764733333333333 -1.1194133333333331 0.04858666666666667 -0.06326 0.0947 -0.12887333333333334 0.17426666666666668 -0.204 0.08426 -0.07956666666666666 0.13788666666666666 -0.12228 0.19565333333333335 -0.15183333333333332 0.077 -0.03939333333333333 0.16157333333333332 -0.06046 0.24783333333333335 -0.06652Z"
      />
    </Svg>
  );
}

/** The solid/filled counterpart to WhatsAppIcon above, vector-traced (via
 *  potrace) from the filled-badge artwork supplied for this app — used for
 *  the WhatsApp tab's active state, so the glyph switches from the outline
 *  mark to this solid one on selection, mirroring WhatsApp's own tab bar. */
export function WhatsAppIconFilled({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 302 283">
      <G transform="translate(0, 283) scale(0.1, -0.1)">
        <Path
          fill={color}
          d="M1440 2764 c-19 -2 -76 -11 -126 -19 -277 -45 -570 -213 -759 -434 -93 -110 -136 -174 -200 -306 -89 -182 -125 -348 -125 -571 0 -224 41 -406 132 -590 l41 -83 -42 -153 c-24 -84 -47 -164 -51 -178 -21 -59 -91 -343 -86 -347 5 -5 132 26 376 90 52 14 138 37 192 51 53 14 105 26 116 26 11 0 50 -13 86 -29 201 -91 347 -123 561 -122 110 0 177 5 250 20 403 80 736 329 929 694 101 192 149 377 149 577 0 410 -187 775 -519 1013 -126 90 -332 177 -474 200 -70 11 -311 20 -370 11z m-141 -857 c6 -4 20 -27 31 -52 11 -24 36 -78 55 -120 19 -42 35 -83 35 -91 0 -27 -22 -57 -62 -84 -41 -28 -58 -51 -58 -78 0 -22 73 -112 161 -199 97 -96 212 -176 276 -194 41 -11 48 -9 94 18 27 16 58 44 69 61 28 46 60 42 170 -21 52 -29 109 -62 128 -72 32 -18 33 -20 30 -72 -4 -70 -40 -133 -102 -181 -73 -57 -111 -70 -207 -70 -98 0 -151 15 -277 76 -174 85 -325 207 -467 378 -65 79 -157 220 -181 278 -22 54 -29 157 -14 204 25 75 108 150 184 165 38 8 115 1 135 -11z"
        />
      </G>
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

/** The outline counterpart to RemindersIcon above — a plain stroked
 *  clipboard with checklist lines, used for the Reminders tab's inactive
 *  state, the same outline/filled pairing as WhatsApp's. */
export function RemindersIconOutline({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={5} y={4.6} width={14} height={16.4} rx={2} stroke={color} strokeWidth={1.7} />
      <Rect x={9} y={2.3} width={6} height={3} rx={1} stroke={color} strokeWidth={1.7} />
      <Path
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        d="M8.5 10.5h7M8.5 14h7M8.5 17.5h4.5"
      />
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

/** The outline counterpart to NotesIcon above — a plain stroked clipboard
 *  with a pencil, used for the Notes tab's inactive state, the same
 *  outline/filled pairing as WhatsApp's. */
export function NotesIconOutline({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={5} y={4.6} width={14} height={16.4} rx={2} stroke={color} strokeWidth={1.7} />
      <Rect x={9} y={2.3} width={6} height={3} rx={1} stroke={color} strokeWidth={1.7} />
      <Path
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.3 18.2l0.9-3 5.3-5.3a1.3 1.3 0 0 1 1.8 1.8l-5.3 5.3-2.7 1.2Z"
      />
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

/** The outline counterpart to EventsIcon above — a plain stroked calendar
 *  with a checkmark, used for the Events tab's inactive state, the same
 *  outline/filled pairing as WhatsApp's. */
export function EventsIconOutline({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={4} y={5} width={16} height={15} rx={2} stroke={color} strokeWidth={1.7} />
      <Path stroke={color} strokeWidth={1.7} strokeLinecap="round" d="M4 9.3h16M8 3.3v3M16 3.3v3" />
      <Path
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 13.2l1.9 1.9 4-4"
      />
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

/** The outline counterpart to DocumentsIcon above — a plain stroked page
 *  with a folded corner, used for the Documents tab's inactive state, the
 *  same outline/filled pairing as WhatsApp's. */
export function DocumentsIconOutline({ size = 22, color = colors.textOnDark }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M7 3.5h7l3 3v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z"
      />
      <Path stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" d="M14 3.5v3h3" />
      <Path stroke={color} strokeWidth={1.7} strokeLinecap="round" d="M8.5 12.5h7M8.5 15.3h7M8.5 18h4.5" />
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
