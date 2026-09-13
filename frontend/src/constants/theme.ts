/**
 * Aasra design tokens mimicking the Turing Lab reference style.
 */
const ink = "#20150f";

export const lightColors = {
  canvas: "#f6f1e8",
  background: "#f6f1e8",
  surface: "#ffffff",
  surfaceMuted: "#efe5d6",
  surfaceElevated: "#ffffff",
  border: "#d9c9b0",
  borderLight: "#bea889",
  text: ink,
  textSecondary: "#56412f",
  textMuted: "#8d765e",
  primary: "#215f63",
  primaryDark: "#1a4c4f",
  primaryLight: "rgba(33, 95, 99, 0.11)",
  primaryMuted: "rgba(33, 95, 99, 0.22)",
  accent: "#b6462f",
  accentLight: "rgba(182, 70, 47, 0.12)",
  danger: "#b6462f",
  dangerLight: "#fff1ee",
  success: "#1f5b33",
  successLight: "#eefaf1",
  warning: "#a77612",
  warningLight: "rgba(167, 118, 18, 0.13)",
  focus: "#215f63",
  focusRing: "rgba(33, 95, 99, 0.12)",
  white: "#ffffff",
  overlay: "rgba(32, 21, 15, 0.18)",
} as const;

export const colors = lightColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 7,
  md: 10,
  lg: 16,
  xl: 24,
  xxl: 28,
  pill: 999,
} as const;

export const borderWidth = {
  thin: 1,
  default: 1.5,
  thick: 2,
} as const;

export const iconSize = {
  sm: 14,
  md: 16,
  lg: 18,
  xl: 22,
  nav: 22,
} as const;

export const motion = {
  durationFast: 150,
  durationNormal: 220,
  pressScale: 0.98,
  pressOpacity: 0.92,
} as const;

export const touchTarget = 44;

export const shadows = {
  card: {
    shadowColor: "#3b2512",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.08,
    shadowRadius: 38,
    elevation: 4,
  },
  float: {
    shadowColor: "#472e12",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.08,
    shadowRadius: 34,
    elevation: 6,
  },
  button: {
    shadowColor: "#1a1410",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 3,
  },
} as const;

export const typography = {
  display: { fontSize: 32, fontFamily: "PlayfairDisplay-Bold", fontWeight: "700" as const, lineHeight: 40, letterSpacing: 0.3 },
  hero: { fontSize: 32, fontFamily: "PlayfairDisplay-Bold", fontWeight: "700" as const, lineHeight: 40, letterSpacing: 0.3 },
  h1: { fontSize: 26, fontFamily: "PlayfairDisplay-Bold", fontWeight: "700" as const, lineHeight: 32, letterSpacing: 0.3 },
  h2: { fontSize: 22, fontFamily: "PlayfairDisplay-Bold", fontWeight: "700" as const, lineHeight: 28 },
  h3: { fontSize: 18, fontFamily: "DMSans-Bold", fontWeight: "700" as const, lineHeight: 24 },
  body: { fontSize: 15, fontFamily: "DMSans-Medium", fontWeight: "500" as const, lineHeight: 24 },
  bodySmall: { fontSize: 13, fontFamily: "DMSans-Medium", fontWeight: "500" as const, lineHeight: 20 },
  caption: { fontSize: 11, fontFamily: "DMSans-Medium", fontWeight: "500" as const, lineHeight: 16 },
  label: { fontSize: 11, fontFamily: "DMSans-Bold", fontWeight: "700" as const, lineHeight: 16, letterSpacing: 0.8, textTransform: "uppercase" as const },
  numeric: {
    fontSize: 16,
    fontFamily: "JetBrainsMono-Medium",
    fontWeight: "500" as const,
    lineHeight: 24,
    letterSpacing: 0.3,
  },
} as const;
