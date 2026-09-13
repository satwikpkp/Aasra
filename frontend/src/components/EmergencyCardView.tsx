import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@/components/Ionicons";
import { Badge } from "@/components/ui/Badge";
import { Callout } from "@/components/ui/Callout";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { formatUpdatedAt } from "@/constants/memory";
import { SAFETY_COPY, statusLabel, statusTone } from "@/constants/emergency";
import { colors, iconSize, spacing, typography } from "@/constants/theme";
import type { EmergencyCardPayload, EmergencyContact, EmergencyLine } from "@/services/api";

type Props = {
  card: EmergencyCardPayload;
  emptyMessage?: string;
};

function LineList({
  title,
  items,
  empty,
  icon,
  emphasize,
}: {
  title: string;
  items: EmergencyLine[];
  empty: string;
  icon: string;
  emphasize?: boolean;
}) {
  return (
    <Card
      padding="md"
      style={[styles.section, emphasize ? styles.allergyCard : undefined]}
      accessibilityLabel={`${title}. ${items.length ? items.map((item) => item.name).join(", ") : empty}`}
    >
      <View style={styles.sectionHead}>
        <Ionicons name={icon} size={iconSize.lg} color={emphasize ? colors.danger : colors.text} />
        <Text style={[styles.sectionTitle, emphasize && styles.allergyTitle]}>{title}</Text>
        {emphasize ? <Badge label="Allergy" tone="danger" /> : null}
      </View>
      {items.length ? (
        items.map((item, index) => (
          <View key={`${item.name}-${index}`} style={styles.item}>
            <Text style={[styles.itemName, emphasize && styles.allergyName]}>{item.name}</Text>
            {item.detail ? <Text style={styles.itemDetail}>{item.detail}</Text> : null}
          </View>
        ))
      ) : (
        <Text style={styles.missing}>{empty}</Text>
      )}
    </Card>
  );
}

function ContactList({ contacts }: { contacts: EmergencyContact[] }) {
  return (
    <Card
      padding="md"
      style={styles.section}
      accessibilityLabel={`Emergency contacts. ${contacts.length ? contacts.map((item) => item.name).join(", ") : "None recorded"}`}
    >
      <View style={styles.sectionHead}>
        <Ionicons name="person-outline" size={iconSize.lg} color={colors.text} />
        <Text style={styles.sectionTitle}>Emergency contacts</Text>
      </View>
      {contacts.length ? (
        contacts.map((item, index) => (
          <View key={`${item.name}-${index}`} style={styles.item}>
            <Text style={styles.itemName}>{item.name}</Text>
            {item.relationship ? <Text style={styles.itemDetail}>{item.relationship}</Text> : null}
            <Text style={styles.phone}>{item.phone}</Text>
          </View>
        ))
      ) : (
        <Text style={styles.missing}>No emergency contact recorded</Text>
      )}
    </Card>
  );
}

export function EmergencyCardView({ card, emptyMessage }: Props) {
  const isEmpty = card.verification_status === "empty" && !card.content.trim();
  const tone = statusTone(card.verification_status);
  const verifiedLabel = card.verified_at
    ? `Last verified ${formatUpdatedAt(card.verified_at)}`
    : "Last verified time not recorded";

  if (isEmpty) {
    return (
      <>
        <Badge label={statusLabel(card.verification_status)} tone={tone} />
        <EmptyState message={emptyMessage ?? "No emergency card has been written yet."} />
        <Callout message={SAFETY_COPY} icon="alert-circle-outline" />
      </>
    );
  }

  return (
    <View style={styles.stack}>
      <Card padding="md" style={styles.identity} accessibilityLabel={`Name ${card.display_name || card.profile_name || "not recorded"}`}>
        <Text style={styles.kicker}>Name</Text>
        <Text style={styles.name}>{card.display_name || card.profile_name || "Not recorded"}</Text>
        <View style={styles.metaRow}>
          <Badge label={statusLabel(card.verification_status)} tone={tone} />
        </View>
        <Text style={styles.verified}>{verifiedLabel}</Text>
        {card.missing_fields.length ? (
          <Text style={styles.missingList}>
            Missing: {card.missing_fields.join(", ")}
          </Text>
        ) : null}
      </Card>

      <LineList
        title="Critical conditions"
        items={card.conditions}
        empty="No critical conditions recorded"
        icon="heart-outline"
      />
      <LineList
        title="Allergies"
        items={card.allergies}
        empty="No allergies recorded"
        icon="alert-circle-outline"
        emphasize
      />
      <LineList
        title="Medications"
        items={card.medications}
        empty="No medications recorded"
        icon="medkit-outline"
      />
      <ContactList contacts={card.contacts} />

      {card.notes.trim() && (card.structured || !card.allergies.length) ? (
        <>
          <SectionHeader title="Other notes" spaced />
          <Card padding="md">
            <Text style={styles.notes}>{card.notes}</Text>
          </Card>
        </>
      ) : null}

      <Callout message={SAFETY_COPY} icon="alert-circle-outline" />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  identity: { gap: spacing.sm },
  kicker: { ...typography.label, color: colors.textSecondary, textTransform: "uppercase" },
  name: { ...typography.h1, color: colors.text },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  verified: { ...typography.caption, color: colors.textSecondary },
  missingList: { ...typography.bodySmall, color: colors.warning },
  section: { gap: spacing.sm },
  allergyCard: {
    backgroundColor: colors.dangerLight,
    borderColor: colors.danger,
    borderWidth: 1.5,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  sectionTitle: { ...typography.h3, color: colors.text, flex: 1 },
  allergyTitle: { color: colors.danger },
  item: { gap: 2 },
  itemName: { ...typography.body, color: colors.text, fontWeight: "600" },
  allergyName: { ...typography.body, color: colors.text, fontWeight: "700" },
  itemDetail: { ...typography.bodySmall, color: colors.textSecondary },
  phone: { ...typography.h3, color: colors.text, letterSpacing: 0.3 },
  missing: { ...typography.bodySmall, color: colors.textSecondary, fontStyle: "italic" },
  notes: { ...typography.body, color: colors.text },
});
