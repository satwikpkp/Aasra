import { Share, StyleSheet, Text, View } from "react-native";
import { Badge } from "@/components/ui/Badge";
import { Callout } from "@/components/ui/Callout";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { categoryLabel, formatUpdatedAt } from "@/constants/memory";
import { colors, spacing, typography } from "@/constants/theme";
import type { HandoverItem, HandoverPayload } from "@/services/api";

type Props = {
  handover: HandoverPayload;
  compact?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  allowShare?: boolean;
};

const SECTIONS: { key: keyof Pick<HandoverPayload, "watch_outs" | "pending" | "upcoming" | "completed" | "questions" | "what_changed">; title: string; empty: string }[] = [
  { key: "watch_outs", title: "Watch-outs", empty: "No allergies, medications, or symptoms flagged." },
  { key: "pending", title: "Pending", empty: "No pending items recorded in care memory." },
  { key: "upcoming", title: "Upcoming", empty: "No upcoming appointments recorded." },
  { key: "completed", title: "Completed", empty: "No completed items recorded. Aasra does not log doses given." },
  { key: "questions", title: "Questions for the next caregiver", empty: "No questions saved for the next caregiver." },
  { key: "what_changed", title: "Changed since last handover", empty: "No changes since the previous handover — or this is the first briefing." },
];

function confidenceLabel(item: HandoverItem): string {
  return item.confidence === "from_care_memory" ? "From care memory" : "Uncertain";
}

function sourceLabel(item: HandoverItem): string {
  const origin = item.source || item.verified_by;
  const category = item.category ? categoryLabel(item.category) : null;
  return [category, origin].filter(Boolean).join(" · ");
}

export function formatHandoverShareText(handover: HandoverPayload): string {
  const lines = [
    "Aasra shift handover",
    handover.current_status,
    handover.summary,
    "",
    "Contains care information. Share only with the next caregiver.",
    "Not a medical diagnosis. From saved care facts only.",
  ];
  for (const section of SECTIONS) {
    const items = handover[section.key];
    if (!items.length) continue;
    lines.push("", section.title);
    for (const item of items) {
      lines.push(`- ${item.text}`);
    }
  }
  if (handover.generated_at) {
    lines.push("", `Last generated ${formatUpdatedAt(handover.generated_at)}`);
  }
  return lines.join("\n");
}

function ItemCard({ item, emphasizeUrgent }: { item: HandoverItem; emphasizeUrgent: boolean }) {
  const urgent = emphasizeUrgent && item.priority === "urgent";
  return (
    <Card
      padding="md"
      style={[styles.itemCard, urgent ? styles.urgentCard : undefined]}
      accessibilityLabel={`${urgent ? "Urgent. " : ""}${item.text}. ${confidenceLabel(item)}`}
    >
      <View style={styles.itemHeader}>
        {urgent ? <Badge label="Urgent" tone="danger" /> : null}
        <Badge label={confidenceLabel(item)} tone={item.confidence === "from_care_memory" ? "primary" : "warning"} />
      </View>
      <Text style={styles.itemText}>{item.text}</Text>
      <Text style={styles.itemMeta}>{sourceLabel(item) || "Saved fact"}</Text>
    </Card>
  );
}

export function HandoverBriefing({
  handover,
  compact = false,
  refreshing,
  onRefresh,
  allowShare = false,
}: Props) {
  const visibleSections = compact
    ? SECTIONS.filter((section) => section.key === "watch_outs" || section.key === "pending")
    : SECTIONS;

  async function shareHandover() {
    try {
      await Share.share({ message: formatHandoverShareText(handover) });
    } catch {
      // User dismissed the sheet or sharing is unavailable.
    }
  }

  if (!handover.has_facts) {
    return (
      <EmptyState message="No care information yet. Add saved facts to generate a handover." />
    );
  }

  return (
    <View style={styles.wrap}>
      <Card padding="md" style={styles.statusCard}>
        <View style={styles.statusHeader}>
          <Text style={styles.statusTitle}>Current status</Text>
          {handover.fallback ? (
            <Badge label="Fallback from saved facts" tone="warning" />
          ) : (
            <Badge label="AI-phrased from saved facts" tone="primary" />
          )}
        </View>
        <Text style={styles.statusBody}>{handover.current_status}</Text>
        <Text style={styles.summary}>{handover.summary}</Text>
        <Text style={styles.generated}>
          Last generated {formatUpdatedAt(handover.generated_at)}
          {handover.from_cache ? " · cached" : ""}
        </Text>
      </Card>

      {visibleSections.map((section) => {
        const items = handover[section.key];
        const showEmpty = !compact;
        if (!items.length && !showEmpty) return null;
        return (
          <View key={section.key} style={styles.section}>
            <SectionHeader title={section.title} />
            {items.length ? (
              items.map((item, index) => (
                <ItemCard
                  key={`${section.key}-${item.memory_id ?? index}`}
                  item={item}
                  emphasizeUrgent={section.key === "watch_outs"}
                />
              ))
            ) : (
              <Text style={styles.emptySection}>{section.empty}</Text>
            )}
          </View>
        );
      })}

      {compact ? (
        <Text style={styles.compactHint}>Open the full handover for upcoming items, questions, and changes.</Text>
      ) : (
        <Callout message="Answers are not a medical diagnosis. This briefing only uses saved care facts and does not record whether a dose was given." />
      )}

      {allowShare ? (
        <Callout
          icon="share-outline"
          message="Sharing sends care information off this device. Use it only for the next caregiver."
        />
      ) : null}

      {onRefresh || allowShare ? (
        <View style={styles.actions}>
          {onRefresh ? (
            <SecondaryButton
              label={refreshing ? "Refreshing…" : "Refresh"}
              onPress={onRefresh}
              disabled={refreshing}
              accessibilityLabel="Refresh handover"
            />
          ) : null}
          {allowShare ? (
            <SecondaryButton
              label="Share briefing"
              onPress={() => void shareHandover()}
              accessibilityLabel="Share handover briefing"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md, marginBottom: spacing.md },
  statusCard: { gap: spacing.sm },
  statusHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  statusTitle: { ...typography.h3, color: colors.text, flex: 1 },
  statusBody: { ...typography.body, color: colors.text },
  summary: { ...typography.bodySmall, color: colors.textSecondary },
  generated: { ...typography.caption, color: colors.textMuted },
  section: { gap: spacing.sm },
  itemCard: { gap: spacing.xs },
  urgentCard: {
    borderLeftWidth: 3,
    borderLeftColor: colors.danger,
    backgroundColor: colors.dangerLight,
  },
  itemHeader: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  itemText: { ...typography.body, color: colors.text },
  itemMeta: { ...typography.caption, color: colors.textMuted },
  emptySection: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: spacing.sm },
  compactHint: { ...typography.caption, color: colors.textMuted },
  actions: { gap: spacing.sm },
});
