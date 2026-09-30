import { StyleSheet, Text, View } from "react-native";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { formatUpdatedAt } from "@/constants/memory";
import { colors, spacing, typography } from "@/constants/theme";
import type { WorkspaceSummary } from "@/services/api";

type Props = {
  summary: WorkspaceSummary;
};

export function ProfileSummary({ summary }: Props) {
  const needs = summary.key_needs.slice(0, 3);

  return (
    <Card style={styles.card} padding="md">
      <View style={styles.header}>
        <View style={styles.identity}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{summary.name || "Care profile"}</Text>
            <Badge
              label={summary.care_status_label}
              tone={summary.care_status === "active" ? "success" : "warning"}
              dot
            />
          </View>
          <Text style={styles.question}>What does this caregiver need to know right now?</Text>
        </View>
      </View>
      <Text style={styles.meta}>Last updated {formatUpdatedAt(summary.last_updated_at)}</Text>
      {needs.length ? (
        <View style={styles.needs}>
          <Text style={styles.needsLabel}>Key needs</Text>
          {needs.map((need) => (
            <Text key={need} style={styles.need}>
              {need}
            </Text>
          ))}
        </View>
      ) : (
        <Text style={styles.emptyNeeds}>
          No key medications or symptoms yet. Add care information below.
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, marginBottom: spacing.md },
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  identity: { flex: 1, gap: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  name: { ...typography.h2, color: colors.text, textTransform: "capitalize" },
  question: { ...typography.bodySmall, color: colors.textSecondary },
  meta: { ...typography.caption, color: colors.textMuted },
  needs: { gap: spacing.xs },
  needsLabel: { ...typography.label, color: colors.text },
  need: { ...typography.bodySmall, color: colors.text },
  emptyNeeds: { ...typography.bodySmall, color: colors.textSecondary },
});
