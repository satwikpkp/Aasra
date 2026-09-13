import { StyleSheet, Text, View } from "react-native";
import { PressableScale } from "@/components/ui/PressableScale";
import { colors, radius, spacing, typography } from "@/constants/theme";

type Props = {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  icon?: React.ReactNode;
  compact?: boolean;
  accessibilityLabel?: string;
};

export function SecondaryButton({ label, onPress, disabled, icon, compact, accessibilityLabel }: Props) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      style={[styles.btn, compact && styles.compact, disabled && styles.disabled]}
    >
      <View style={styles.content}>
        {icon}
        <Text style={styles.label}>{label}</Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  compact: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    alignSelf: "flex-start",
  },
  disabled: {
    opacity: 0.5,
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  label: {
    ...typography.body,
    fontFamily: "DMSans-Bold",
    color: colors.primary,
    fontWeight: "700",
  },
});
