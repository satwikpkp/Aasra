import { StyleSheet, Text, View } from "react-native";
import Ionicons, { glyphMap } from "@/components/Ionicons";
import { Card } from "@/components/ui/Card";
import { colors, iconSize, spacing, typography } from "@/constants/theme";

type Props = {
  message: string;
  icon?: keyof typeof glyphMap;
};

export function Callout({ message, icon = "information-circle-outline" }: Props) {
  return (
    <Card soft padding="md" style={styles.card}>
      <View style={styles.row}>
        <Ionicons name={icon} size={iconSize.lg} color={colors.primary} />
        <Text style={styles.text}>{message}</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: spacing.md },
  row: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  text: { ...typography.bodySmall, color: colors.textSecondary, flex: 1 },
});
