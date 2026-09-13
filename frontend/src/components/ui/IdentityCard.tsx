import { StyleSheet, Text, View, ViewProps } from "react-native";
import { Badge, BadgeTone } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { colors, spacing, typography } from "@/constants/theme";

type Props = ViewProps & {
  title: string;
  subtitle: string;
  badgeLabel: string;
  badgeTone?: BadgeTone;
};

export function IdentityCard({
  title,
  subtitle,
  badgeLabel,
  badgeTone = "success",
  style,
  ...rest
}: Props) {
  return (
    <Card {...rest} style={[styles.card, style]} padding="md" soft>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>
        <Badge label={badgeLabel} tone={badgeTone} dot />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.lg },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  text: { flex: 1, gap: 2 },
  title: { ...typography.h2, color: colors.text },
  subtitle: { ...typography.bodySmall, color: colors.textSecondary },
});
