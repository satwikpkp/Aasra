import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { colors, spacing, typography } from "@/constants/theme";
import type { ChatMessage } from "@/hooks/useCareChat";

type Props = {
  message: ChatMessage;
  onRetry?: (question: string) => void;
};

function groundingLabel(grounding: ChatMessage["grounding"]) {
  if (grounding === "care_memory") return { label: "From care memory", tone: "success" as const };
  if (grounding === "general_guidance") {
    return { label: "General guidance — not a saved fact", tone: "warning" as const };
  }
  if (grounding === "no_match") return { label: "Not in care memory", tone: "muted" as const };
  return null;
}

export function ChatAnswerCard({ message, onRetry }: Props) {
  const [whyOpen, setWhyOpen] = useState(false);
  const isUser = message.role === "user";
  const badge = !isUser ? groundingLabel(message.grounding) : null;
  const isClearAllergyAnswer = Boolean(
    !isUser &&
      message.grounding === "care_memory" &&
      /allerg(?:y|ies|ic)/i.test(message.question ?? "") &&
      !/conflict/i.test(message.why ?? ""),
  );

  return (
    <View style={[styles.wrap, isUser && styles.userWrap]}>
      <Card
        soft={!isUser}
        elevated={isUser}
        padding="md"
        style={[styles.bubble, isUser && styles.userBubble]}
      >
        {message.status === "pending" ? (
          <View style={styles.pendingRow} accessibilityLabel="Looking in the care profile">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.pendingText}>{message.text}</Text>
          </View>
        ) : (
          <>
            {!isClearAllergyAnswer && badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
            <Text
              style={[
                styles.body,
                isUser && styles.userText,
                Boolean(badge) && !isClearAllergyAnswer && styles.bodySpaced,
              ]}
            >
              {message.text}
            </Text>
            {!isUser && !isClearAllergyAnswer && message.status === "ok" ? (
              <Text style={styles.safety}>This is not a medical diagnosis.</Text>
            ) : null}
            {!isUser && !isClearAllergyAnswer && message.why ? (
              <SecondaryButton
                compact
                label={whyOpen ? "Hide why this answer" : "Why this answer"}
                onPress={() => setWhyOpen((open) => !open)}
                accessibilityLabel={whyOpen ? "Hide why this answer" : "Show why this answer"}
              />
            ) : null}
            {!isClearAllergyAnswer && whyOpen && message.why ? <Text style={styles.why}>{message.why}</Text> : null}
            {!isClearAllergyAnswer && !isUser && message.grounding === "care_memory" && message.sources && message.sources.length > 0 ? (
              <View style={styles.sources}>
                <Text style={styles.sourcesTitle}>Saved facts used</Text>
                {message.sources.map((source, index) => (
                  <Text key={`${source.memory_id ?? "src"}-${index}`} style={styles.sourceItem}>
                    {source.category ? `${source.category}: ` : ""}
                    {source.excerpt}
                    {source.source ? ` (${source.source})` : ""}
                  </Text>
                ))}
              </View>
            ) : null}
            {message.status === "error" && message.question && onRetry ? (
              <SecondaryButton
                compact
                label="Retry"
                onPress={() => onRetry(message.question!)}
                accessibilityLabel="Retry this question"
              />
            ) : null}
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "flex-start" },
  userWrap: { alignItems: "flex-end" },
  bubble: { maxWidth: "88%", gap: spacing.sm },
  userBubble: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  pendingText: { ...typography.body, color: colors.textSecondary, flex: 1 },
  body: { ...typography.body, color: colors.textSecondary },
  bodySpaced: { marginTop: spacing.xs },
  userText: { color: colors.white },
  safety: { ...typography.caption, color: colors.textMuted },
  why: { ...typography.bodySmall, color: colors.textSecondary },
  sources: { gap: spacing.xs },
  sourcesTitle: { ...typography.label, color: colors.text },
  sourceItem: { ...typography.caption, color: colors.textSecondary },
});
