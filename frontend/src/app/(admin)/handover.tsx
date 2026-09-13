import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { HandoverBriefing } from "@/components/HandoverBriefing";
import { Card } from "@/components/ui/Card";
import { LoadingState } from "@/components/ui/LoadingState";
import { Screen } from "@/components/ui/Screen";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { useSession } from "@/context/SessionContext";
import { api, type HandoverPayload } from "@/services/api";
import { colors, spacing, typography } from "@/constants/theme";

export default function HandoverScreen() {
  const { profileId, firebaseUser } = useSession();
  const [handover, setHandover] = useState<HandoverPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (!profileId || !firebaseUser) {
      setLoading(false);
      return;
    }
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const payload = await api.getHandover(profileId, firebaseUser.uid, refresh);
      setHandover(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load handover.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profileId, firebaseUser]);

  useEffect(() => {
    void load(false);
  }, [load]);

  return (
    <Screen navTitle="Shift handover" navSubtitle="What caregivers see at shift start">
      <Text style={styles.lead}>
        Scannable briefing from saved care facts. Urgent items are listed first.
      </Text>
      {loading && !handover ? (
        <LoadingState />
      ) : error && !handover ? (
        <Card padding="md" style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <SecondaryButton label="Retry" onPress={() => void load(false)} />
        </Card>
      ) : handover ? (
        <HandoverBriefing
          handover={handover}
          refreshing={refreshing}
          onRefresh={() => void load(true)}
          allowShare
        />
      ) : null}
      {error && handover ? (
        <Card padding="md" style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  errorCard: { backgroundColor: colors.dangerLight, marginBottom: spacing.md, gap: spacing.sm },
  errorText: { ...typography.body, color: colors.danger },
});
