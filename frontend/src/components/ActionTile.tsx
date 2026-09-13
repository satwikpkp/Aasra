import Ionicons, { glyphMap } from "@/components/Ionicons";
import { StyleSheet, Text, View } from "react-native";
import { PressableScale } from "@/components/ui/PressableScale";
import { colors, iconSize, radius, shadows, spacing, touchTarget, typography } from "@/constants/theme";

type Props = {
  icon: keyof typeof glyphMap;
  title: string;
  subtitle: string;
  onPress?: () => void;
  accent?: string;
};

export function ActionTile({ icon, title, subtitle, onPress, accent = colors.primary }: Props) {
  return (
    <PressableScale onPress={onPress} style={styles.tile}>
      <View style={[styles.iconWrap, { backgroundColor: `${accent}14` }]}>
        <Ionicons name={icon} size={iconSize.xl} color={accent} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={iconSize.md} color={colors.textMuted} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  tile: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  iconWrap: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...typography.body,
    color: colors.text,
    fontWeight: "600",
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
