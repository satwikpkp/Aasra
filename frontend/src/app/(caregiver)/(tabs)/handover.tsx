import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { HandoverBriefing } from "@/components/HandoverBriefing";
import { Card } from "@/components/ui/Card";
import { CaregiverDrawerMenu } from "@/components/ui/CaregiverDrawerMenu";
import { LoadingState } from "@/components/ui/LoadingState";
import { Screen } from "@/components/ui/Screen";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { useSession } from "@/context/SessionContext";
import { api, type HandoverPayload } from "@/services/api";
import { caregiverCache } from "@/services/cache";
import { caregiverAccessMessage, isCaregiverAccessError } from "@/services/caregiverAccess";
import { colors, spacing, typography } from "@/constants/theme";

export default function CaregiverHandoverScreen() {
  const { caregiverName, caregiverToken, caregiverSessionToken } = useSession();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [handover, setHandover] = useState<HandoverPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (!caregiverToken || !caregiverSessionToken) {
      router.replace("/(caregiver)/welcome");
      return;
    }

    if (!refresh) {
      const cached = await caregiverCache.getHandover(caregiverToken);
      if (cached) {
        setHandover(cached);
        setLoading(false);
        return;
      }
    }

    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const payload = await api.caregiverHandover(caregiverToken, caregiverSessionToken, refresh);
      setHandover(payload);
      await caregiverCache.saveHandover(caregiverToken, payload);
    } catch (err: unknown) {
      const message = caregiverAccessMessage(err, "Failed to load handover.");
      const lost = isCaregiverAccessError(err instanceof Error ? err.message : message);
      setError(message);
      if (lost) {
        await caregiverCache.clear(caregiverToken);
        setTimeout(() => router.replace("/(caregiver)/welcome"), 3000);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [caregiverToken, caregiverSessionToken]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const initials = caregiverName?.charAt(0).toUpperCase() ?? "C";

  return (
    <>
      <Screen
        navTitle={`Good shift, ${caregiverName ?? "caregiver"}`}
        navSubtitle="Shift handover briefing"
        avatarInitials={initials}
        showMenu
        onMenuPress={() => setDrawerOpen(true)}
      >
        <Text style={styles.lead}>
          Scan watch-outs and pending items first. This briefing uses saved care facts only.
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
      </Screen>

      <CaregiverDrawerMenu visible={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  lead: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: spacing.md },
  errorCard: { backgroundColor: colors.dangerLight, gap: spacing.sm },
  errorText: { ...typography.body, color: colors.danger },
});
