import { ReactNode, Ref } from "react";
import {
  Modal,
  Platform,
  Pressable,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, font, radius, shadow, spacing, touch, type } from "@/constants/theme";

// NorCalHunt design system (Build 8). Calm, big, readable: every screen is
// built from these pieces so the look stays one thing.
//
//   Screen · ScreenHeader (Header) · Card · SectionLabel · BigButton · Button
//   Pill · Chip · SegmentedPicker · Counter · StatTile · Stat · ListRow
//   EmptyState · Avatar · IconBadge · Bar · Sheet

type IconName = keyof typeof Ionicons.glyphMap;

export function Screen({
  children,
  scroll = true,
  scrollRef,
  onScroll,
}: {
  children: ReactNode;
  scroll?: boolean;
  scrollRef?: Ref<ScrollView>;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
}) {
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {scroll ? (
        <ScrollView
          ref={scrollRef}
          onScroll={onScroll}
          scrollEventThrottle={onScroll ? 32 : undefined}
          keyboardDismissMode="on-drag"
          style={styles.flex}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={styles.flex}>{children}</View>
      )}
    </SafeAreaView>
  );
}

/** Go back, or to a sensible tab when the screen was opened by a deep link. */
export function goBack(fallback: "/" | "/friends" | "/tracker" | "/map" = "/") {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/**
 * Big friendly screen title. `eyebrow` is a small line above it (date, place);
 * `onBack` adds a round back button for pushed stack screens.
 */
export function ScreenHeader({
  eyebrow,
  title,
  subtitle,
  right,
  onBack,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onBack?: () => void;
}) {
  return (
    <View style={styles.headerWrap}>
      {onBack ? (
        <Pressable onPress={onBack} style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={colors.inkStrong} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      ) : null}
      <View style={styles.header}>
        <View style={styles.flex}>
          {eyebrow ? <Text style={type.eyebrow}>{eyebrow}</Text> : null}
          <Text style={type.h1} accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? <Text style={[type.body, { color: colors.inkMuted, marginTop: 2 }]}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    </View>
  );
}

/** Older name for ScreenHeader, same props. */
export function Header(props: { eyebrow?: string; title: string; subtitle?: string; right?: ReactNode; onBack?: () => void }) {
  return <ScreenHeader {...props} />;
}

export function Card({
  children,
  style,
  tone = "default",
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** "hero" = dark marsh green block with light type; "soft" = green tint; "warm" = wheat tint. */
  tone?: "default" | "hero" | "soft" | "warm";
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const toneStyle = tone === "hero" ? styles.cardHero : tone === "soft" ? styles.cardSoft : tone === "warm" ? styles.cardWarm : null;
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [styles.card, toneStyle, style, pressed && styles.pressed]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, toneStyle, style]}>{children}</View>;
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.sectionText, styles.flex]} accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

/** Full-width pill button — the one big thing to tap on a screen. */
export function BigButton({
  label,
  onPress,
  icon,
  variant = "primary",
  style,
  disabled,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: "primary" | "secondary" | "dark";
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const fg = variant === "secondary" ? colors.primary : colors.onPrimary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.bigBtn,
        variant === "primary" && styles.bigBtnPrimary,
        variant === "dark" && styles.bigBtnDark,
        variant === "secondary" && styles.bigBtnSecondary,
        pressed && styles.pressed,
        disabled && { opacity: 0.45 },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={22} color={fg} /> : null}
      <Text style={[styles.bigBtnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  icon,
  variant = "primary",
  style,
  disabled,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: "primary" | "ghost" | "danger";
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const fg = variant === "primary" ? colors.onPrimary : variant === "danger" ? colors.danger : colors.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.btn,
        variant === "primary" && styles.btnPrimary,
        variant === "danger" && styles.btnDanger,
        pressed && styles.pressed,
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Small static label, e.g. a quality word or a status. */
export function Pill({
  label,
  tone = "neutral",
  icon,
  onPress,
}: {
  label: string;
  tone?: "neutral" | "primary" | "good" | "warn" | "danger" | "tan";
  icon?: IconName;
  onPress?: () => void;
}) {
  const t = PILL_TONES[tone];
  const body = (
    <>
      {icon ? <Ionicons name={icon} size={14} color={t.fg} /> : null}
      <Text style={[styles.pillText, { color: t.fg }]}>{label}</Text>
    </>
  );
  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.pill, { backgroundColor: t.bg }, pressed && styles.pressed]}>
        {body}
      </Pressable>
    );
  }
  return <View style={[styles.pill, { backgroundColor: t.bg }]}>{body}</View>;
}

const PILL_TONES = {
  neutral: { bg: colors.bgSunken, fg: colors.inkMuted },
  primary: { bg: colors.primarySoft, fg: colors.primaryDark },
  good: { bg: colors.goodSoft, fg: colors.good },
  warn: { bg: colors.warnSoft, fg: colors.warn },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  tan: { bg: colors.wheatSoft, fg: colors.tan },
} as const;

/** Selectable filter chip. */
export function Chip({
  label,
  active,
  onPress,
  onLongPress,
  icon,
  tone = "accent",
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  icon?: IconName;
  tone?: "accent" | "danger" | "good";
}) {
  const fill = tone === "danger" ? colors.danger : tone === "good" ? colors.good : colors.primary;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => [styles.chip, active && { backgroundColor: fill, borderColor: fill }, pressed && styles.pressed]}
    >
      {icon ? <Ionicons name={icon} size={15} color={active ? colors.onPrimary : colors.inkMuted} /> : null}
      <Text style={[styles.chipText, active && { color: colors.onPrimary }]}>{label}</Text>
    </Pressable>
  );
}

/** Two to four equal options in one rounded track. */
export function SegmentedPicker<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segTrack, style]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [styles.segOpt, on && styles.segOptOn, pressed && !on && styles.pressed]}
          >
            {o.icon ? <Ionicons name={o.icon} size={17} color={on ? colors.primaryDark : colors.inkMuted} /> : null}
            <Text style={[styles.segText, on && styles.segTextOn]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Big round (−) n (+) counter. */
export function Counter({
  value,
  onChange,
  min = 0,
  max,
  label,
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  /** For screen readers, e.g. "Mallard drakes". */
  label?: string;
}) {
  const canDown = value > min;
  const canUp = max == null || value < max;
  return (
    <View style={styles.counter}>
      <Pressable
        onPress={() => canDown && onChange(value - 1)}
        disabled={!canDown}
        accessibilityRole="button"
        accessibilityLabel={`Less${label ? ` ${label}` : ""}`}
        hitSlop={6}
        style={({ pressed }) => [styles.counterBtn, !canDown && { opacity: 0.35 }, pressed && styles.pressed]}
      >
        <Ionicons name="remove" size={24} color={colors.inkStrong} />
      </Pressable>
      <Text style={styles.counterValue} accessibilityLabel={`${label ?? "Count"}: ${value}`}>
        {value}
      </Text>
      <Pressable
        onPress={() => canUp && onChange(value + 1)}
        disabled={!canUp}
        accessibilityRole="button"
        accessibilityLabel={`More${label ? ` ${label}` : ""}`}
        hitSlop={6}
        style={({ pressed }) => [styles.counterBtn, styles.counterBtnPlus, !canUp && { opacity: 0.35 }, pressed && styles.pressed]}
      >
        <Ionicons name="add" size={24} color={colors.onPrimary} />
      </Pressable>
    </View>
  );
}

/** Square-ish stat cell: small label, big value, optional sub line. */
export function StatTile({
  label,
  value,
  sub,
  icon,
  tone = "default",
  style,
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: IconName;
  tone?: "default" | "sunken" | "onHero";
  style?: StyleProp<ViewStyle>;
}) {
  const onHero = tone === "onHero";
  return (
    <View style={[styles.tile, tone === "sunken" && styles.tileSunken, onHero && styles.tileOnHero, style]}>
      <View style={styles.tileHead}>
        {icon ? <Ionicons name={icon} size={16} color={onHero ? colors.onDarkMuted : colors.tan} /> : null}
        <Text style={[styles.tileLabel, onHero && { color: colors.onDarkMuted }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text style={[styles.tileValue, onHero && { color: colors.onDark }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? (
        <Text style={[type.caption, onHero && { color: colors.onDarkMuted }]} numberOfLines={2}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/** Compact stat (older call sites): label over a big number. */
export function Stat({ label, value, sub, valueStyle }: { label: string; value: string; sub?: string; valueStyle?: StyleProp<TextStyle> }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, valueStyle]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

/** Tappable row inside a Card: icon, title, subtitle, right slot or chevron. */
export function ListRow({
  icon,
  title,
  subtitle,
  right,
  onPress,
  last,
  muted,
  badge,
  left,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  last?: boolean;
  muted?: boolean;
  badge?: number;
  /** Replaces the icon, e.g. an Avatar. */
  left?: ReactNode;
}) {
  const body = (
    <>
      {left ?? (icon ? <IconBadge name={icon} muted={muted} /> : null)}
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, muted && { color: colors.inkMuted }]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={type.caption} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={20} color={colors.inkFaint} /> : null)}
    </>
  );
  if (!onPress) return <View style={[styles.row, !last && styles.rowDivider]}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [styles.row, !last && styles.rowDivider, pressed && styles.pressed]}>
      {body}
    </Pressable>
  );
}

/** Round tinted icon, used at the start of rows and in empty states. */
export function IconBadge({ name, size = 40, muted, tone = "primary" }: { name: IconName; size?: number; muted?: boolean; tone?: "primary" | "tan" }) {
  const bg = muted ? colors.bgSunken : tone === "tan" ? colors.wheatSoft : colors.primarySoft;
  const fg = muted ? colors.inkFaint : tone === "tan" ? colors.tan : colors.primary;
  return (
    <View style={[styles.iconBadge, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <Ionicons name={name} size={Math.round(size * 0.5)} color={fg} />
    </View>
  );
}

/** Round initials avatar. */
export function Avatar({ name, size = 40, tone = "tan" }: { name: string; size?: number; tone?: "tan" | "primary" }) {
  const initials =
    name
      .replace(/^@/, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: tone === "tan" ? colors.wheatSoft : colors.primarySoft },
      ]}
      accessibilityLabel={name}
    >
      <Text style={[styles.avatarText, { fontSize: size * 0.4, color: tone === "tan" ? colors.tan : colors.primaryDark }]}>{initials}</Text>
    </View>
  );
}

/** Friendly "nothing here yet" block. Never fake data — say what to do next. */
export function EmptyState({
  icon,
  title,
  body,
  action,
  style,
}: {
  icon: IconName;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void; icon?: IconName };
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card style={[styles.empty, style]}>
      <IconBadge name={icon} size={56} tone="tan" />
      <Text style={[type.h3, { textAlign: "center" }]}>{title}</Text>
      {body ? <Text style={[type.body, { color: colors.inkMuted, textAlign: "center" }]}>{body}</Text> : null}
      {action ? <BigButton label={action.label} icon={action.icon} onPress={action.onPress} style={{ marginTop: spacing.sm, alignSelf: "stretch" }} /> : null}
    </Card>
  );
}

export function Bar({ value, max, color = colors.primary, height = 6 }: { value: number; max: number; color?: string; height?: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <View style={[styles.barTrack, { height, borderRadius: height }]}>
      <View style={{ width: `${pct * 100}%`, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

export function Sheet({
  visible,
  onClose,
  title,
  eyebrow,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : undefined}
      onRequestClose={onClose}
      transparent={Platform.OS !== "ios"}
    >
      <View style={styles.sheetBackdrop}>
        <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
          <View style={styles.grabber} />
          <View style={styles.sheetHead}>
            <View style={styles.flex}>
              {eyebrow ? <Text style={type.eyebrow}>{eyebrow}</Text> : null}
              <Text style={type.h2} numberOfLines={2}>
                {title}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close" style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.inkStrong} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.78 },
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: spacing.lg + 2, paddingTop: spacing.md, paddingBottom: 56 },
  headerWrap: { marginBottom: spacing.lg },
  header: { flexDirection: "row", alignItems: "flex-end", gap: spacing.md },
  backBtn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", marginLeft: -6, marginBottom: spacing.sm, paddingVertical: 6, paddingRight: 10 },
  backText: { ...type.body, ...font.medium, color: colors.inkStrong },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg + 2,
    marginBottom: spacing.md,
    ...shadow.card,
  },
  cardHero: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  cardSoft: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft },
  cardWarm: { backgroundColor: colors.wheatSoft, borderColor: colors.wheatSoft },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.xl, marginBottom: spacing.sm + 2 },
  sectionText: { ...font.semibold, fontSize: 19, lineHeight: 25, color: colors.inkStrong },
  bigBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: touch.big,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    marginVertical: spacing.sm,
  },
  bigBtnPrimary: { backgroundColor: colors.primary, ...shadow.raised },
  bigBtnDark: { backgroundColor: colors.primaryDark, ...shadow.raised },
  bigBtnSecondary: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.primary },
  bigBtnText: { ...font.semibold, fontSize: 18 },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: touch.min,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  btnPrimary: { backgroundColor: colors.primary },
  btnDanger: { borderColor: colors.danger },
  btnText: { ...font.semibold, fontSize: 16 },
  pill: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill },
  pillText: { ...font.semibold, fontSize: 14 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipText: { ...font.medium, color: colors.ink, fontSize: 15 },
  segTrack: { flexDirection: "row", backgroundColor: colors.bgSunken, borderRadius: radius.pill, padding: 4, gap: 4, marginBottom: spacing.md },
  segOpt: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, borderRadius: radius.pill, paddingHorizontal: 8 },
  segOptOn: { backgroundColor: colors.surface, ...shadow.card },
  segText: { ...font.medium, fontSize: 15, color: colors.inkMuted },
  segTextOn: { ...font.semibold, color: colors.primaryDark },
  counter: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  counterBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bgSunken,
    borderWidth: 1,
    borderColor: colors.border,
  },
  counterBtnPlus: { backgroundColor: colors.primary, borderColor: colors.primary },
  counterValue: { ...type.numeral, fontSize: 24, minWidth: 34, textAlign: "center" },
  tile: { flex: 1, minWidth: 0, backgroundColor: colors.surface, borderRadius: radius.md + 2, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: 2 },
  tileSunken: { backgroundColor: colors.bgSunken, borderColor: colors.bgSunken },
  tileOnHero: { backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.12)" },
  tileHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  tileLabel: { ...type.label, fontSize: 13, flexShrink: 1 },
  tileValue: { ...type.numeral, fontSize: 22, lineHeight: 28 },
  stat: { flex: 1, minWidth: 0 },
  statLabel: { ...type.label, fontSize: 12 },
  statValue: { ...type.numeral, fontSize: 22, marginTop: 2 },
  statSub: { ...type.caption, fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingVertical: spacing.md },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowTitle: { ...type.title },
  iconBadge: { alignItems: "center", justifyContent: "center" },
  avatar: { alignItems: "center", justifyContent: "center" },
  avatarText: { ...font.bold },
  badge: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 7 },
  badgeText: { ...font.bold, color: colors.onPrimary, fontSize: 13 },
  empty: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl },
  barTrack: { backgroundColor: colors.bgSunken, overflow: "hidden", flex: 1 },
  sheetBackdrop: { flex: 1, backgroundColor: Platform.OS === "ios" ? colors.bg : colors.bgOverlay },
  sheet: {
    flex: 1,
    backgroundColor: colors.bg,
    ...(Platform.OS === "web" ? { maxWidth: 560, width: "100%", alignSelf: "center" as const } : null),
  },
  grabber: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong, marginTop: spacing.sm },
  sheetHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingHorizontal: spacing.lg + 2,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  closeBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.bgSunken },
  sheetBody: { padding: spacing.lg + 2, paddingBottom: 64 },
});
