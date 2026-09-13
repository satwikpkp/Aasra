import { StyleSheet, Text, View, ViewProps } from "react-native";
import { colors, radius, spacing, typography } from "@/constants/theme";

export type BadgeTone = "success" | "primary" | "warning" | "danger" | "muted";

type Props = ViewProps & {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
};

const tones: Record<BadgeTone, { bg: string; fg: string }> = {
  success: { bg: colors.successLight, fg: colors.success },
  primary: { bg: colors.primaryLight, fg: colors.primary },
  warning: { bg: colors.warningLight, fg: colors.warning },
  danger: { bg: colors.dangerLight, fg: colors.danger },
  muted: { bg: colors.surfaceMuted, fg: colors.textSecondary },
};

export function Badge({ label, tone = "success", dot = false, style, ...rest }: Props) {
  const palette = tones[tone];

  return (
    <View {...rest} style={[styles.pill, { backgroundColor: palette.bg }, style]}>
      {dot ? <View style={[styles.dot, { backgroundColor: palette.fg }]} /> : null}
      <Text style={[styles.label, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  label: {
    ...typography.caption,
    fontWeight: "700",
  },
});
