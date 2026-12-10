// NorCalHunt · design tokens (Build 8)
//
// Calm and clean, built for people who aren't phone people: a warm off-white
// page, soft cards with a tan hairline, deep marsh green for the one thing you
// should tap, wheat/tan for accents, and big dark-ink type.
//
// Token NAMES from the old dark theme are kept (bg, ink, accent, onAccent…) and
// remapped, so every screen that reads them picks up the new look. New code
// should prefer the semantic names (primary, surface, tan…) added below.
//
// Build-time palette: screens call StyleSheet.create at module scope, so these
// values are snapshotted at import.

import { Platform, TextStyle, ViewStyle } from "react-native";

const palette = {
  paper: "#F7F4EC",       // page
  card: "#FFFDF8",        // cards
  cardWarm: "#FBF9F3",
  sand: "#F1ECE0",        // inset fields, wells
  sandDeep: "#E9E1CF",
  line: "#E6DCC8",        // soft tan hairline
  lineStrong: "#D8CBB0",
  ink: "#2B2A26",
  inkBody: "#36342E",
  inkMuted: "#6E675A",
  inkFaint: "#968E7C",
  marsh: "#5E7148",       // primary
  marshDeep: "#2F4A2C",   // hero blocks
  marshSoft: "#ECEFE3",
  tan: "#B08A5E",
  wheat: "#D9B77E",
  wheatSoft: "#F5ECDB",
  good: "#4F7A3A",
  goodSoft: "#E6EFDD",
  warn: "#A86A12",
  warnSoft: "#F7EBD3",
  danger: "#B4432F",
  dangerSoft: "#F6E2DC",
  water: "#A8C8CE",
  waterDeep: "#7FA6AE",
  tule: "#9DAF82",
} as const;

export const colors = {
  // surfaces
  bg: palette.paper,              // page background
  bgElevated: palette.card,       // card
  bgSunken: palette.sand,         // inset fields, wells
  bgOverlay: "rgba(43,42,38,0.38)",

  // text
  ink: palette.inkBody,           // body text
  inkStrong: palette.ink,         // headings, big numerals
  inkMuted: palette.inkMuted,     // secondary copy
  inkFaint: palette.inkFaint,     // captions, timestamps

  // accents (old names)
  accent: palette.marsh,          // primary accent — marsh green
  accentDeep: palette.marshDeep,  // pressed, emphasis, progress fills
  accentSoft: palette.marshSoft,  // green tint surface
  onAccent: "#FFFFFF",            // type on a green fill
  rust: palette.tan,              // section markers

  // semantic (new names)
  primary: palette.marsh,
  primaryDark: palette.marshDeep,
  primarySoft: palette.marshSoft,
  onPrimary: "#FFFFFF",
  surface: palette.card,
  surfaceWarm: palette.cardWarm,
  tan: palette.tan,
  wheat: palette.wheat,
  wheatSoft: palette.wheatSoft,
  onDark: "#F7F4EC",              // type on the dark green hero
  onDarkMuted: "rgba(247,244,236,0.72)",

  // signal
  good: palette.good,
  goodSoft: palette.goodSoft,
  warn: palette.warn,
  warnSoft: palette.warnSoft,
  danger: palette.danger,
  dangerSoft: palette.dangerSoft,
  water: palette.water,
  waterDeep: palette.waterDeep,
  tule: palette.tule,
  trail: palette.tan,

  // structural
  border: palette.line,
  borderStrong: palette.lineStrong,
  hairline: "#EEE7D8",
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { sm: 8, md: 12, lg: 18, xl: 20, xxl: 28, pill: 999 } as const;

// Platform sans throughout — it's what people read every day, and it stays
// crisp at large sizes. Weight does the work instead of a display face.
const sans = Platform.select({
  web: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  default: undefined,
});

export const font = {
  regular: { fontFamily: sans, fontWeight: "400" },
  medium: { fontFamily: sans, fontWeight: "500" },
  semibold: { fontFamily: sans, fontWeight: "600" },
  bold: { fontFamily: sans, fontWeight: "700" },
} as const satisfies Record<string, TextStyle>;

/** Kept for older call sites. Prefer spreading `font.bold` / `font.semibold`. */
export const fonts = {
  heading: sans,
  headingSemi: sans,
  body: sans,
  mono: Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, Menlo, Consolas, monospace" }),
} as const;

export const type: Record<
  "display" | "eyebrow" | "h1" | "h2" | "h3" | "title" | "body" | "bodyLarge" | "label" | "caption" | "numeral",
  TextStyle
> = {
  display: { ...font.bold, fontSize: 56, lineHeight: 60, color: colors.primary, fontVariant: ["tabular-nums"] },
  eyebrow: { ...font.semibold, fontSize: 14, lineHeight: 19, color: colors.inkMuted },
  h1: { ...font.bold, fontSize: 32, lineHeight: 38, color: colors.inkStrong, letterSpacing: -0.3 },
  h2: { ...font.bold, fontSize: 24, lineHeight: 30, color: colors.inkStrong, letterSpacing: -0.2 },
  h3: { ...font.semibold, fontSize: 19, lineHeight: 25, color: colors.inkStrong },
  title: { ...font.semibold, fontSize: 17, lineHeight: 22, color: colors.inkStrong },
  body: { ...font.regular, fontSize: 16, lineHeight: 23, color: colors.ink },
  bodyLarge: { ...font.regular, fontSize: 17, lineHeight: 25, color: colors.ink },
  label: { ...font.semibold, fontSize: 14, lineHeight: 18, color: colors.inkMuted },
  caption: { ...font.regular, fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  numeral: { ...font.bold, color: colors.inkStrong, fontVariant: ["tabular-nums"] },
};

/** Soft card lift. Border does most of the work; the shadow is barely there. */
export const shadow: Record<"card" | "raised" | "none", ViewStyle> = {
  none: {},
  card: Platform.select<ViewStyle>({
    ios: { shadowColor: "#5B4A2E", shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
    android: { elevation: 1 },
    default: { boxShadow: "0 2px 10px rgba(91,74,46,0.06)" } as ViewStyle,
  })!,
  raised: Platform.select<ViewStyle>({
    ios: { shadowColor: "#2F4A2C", shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
    android: { elevation: 4 },
    default: { boxShadow: "0 6px 16px rgba(47,74,44,0.18)" } as ViewStyle,
  })!,
};

/** Minimum comfortable touch target. */
export const touch = { min: 48, big: 58 } as const;
