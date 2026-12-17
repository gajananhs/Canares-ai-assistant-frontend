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
export function IconTile({ icon, tone = 'neutral' }: { icon: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const bg =
    tone === 'good' ? colors.successSoft : tone === 'warn' ? colors.warningSoft : tone === 'bad' ? colors.dangerSoft : colors.surfaceRaised;
  return (
    <View style={[styles.iconTile, { backgroundColor: bg }]}>
      <Text style={styles.iconTileGlyph}>{icon}</Text>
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
