import { useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { EmergencyCardView } from "@/components/EmergencyCardView";
import { Card } from "@/components/ui/Card";
import { CaregiverDrawerMenu } from "@/components/ui/CaregiverDrawerMenu";
import { LoadingState } from "@/components/ui/LoadingState";
import { Screen } from "@/components/ui/Screen";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { useSession } from "@/context/SessionContext";
import { api, type EmergencyCardPayload } from "@/services/api";
import { caregiverCache } from "@/services/cache";
import { caregiverAccessMessage, isCaregiverAccessError } from "@/services/caregiverAccess";
import { colors, spacing, typography } from "@/constants/theme";

export default function CaregiverEmergencyScreen() {
  const { caregiverName, caregiverToken, caregiverSessionToken } = useSession();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [card, setCard] = useState<EmergencyCardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!caregiverToken || !caregiverSessionToken) {
      router.replace("/(caregiver)/welcome");
      return;
    }

    (async () => {
      const cached = await caregiverCache.getEmergency(caregiverToken);
      if (cached) {
        setCard(cached);
        setLoading(false);
        return;
      }

      try {
        const payload = await api.caregiverEmergency(caregiverToken, caregiverSessionToken);
        setCard(payload);
        await caregiverCache.saveEmergency(caregiverToken, payload);
      } catch (err: unknown) {
        const message = caregiverAccessMessage(err, "Failed to load emergency card.");
        const lost = isCaregiverAccessError(err instanceof Error ? err.message : message);
        setError(message);
        if (lost) {
          await caregiverCache.clear(caregiverToken);
          setTimeout(() => router.replace("/(caregiver)/welcome"), 3000);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [caregiverToken, caregiverSessionToken]);

  const initials = caregiverName?.charAt(0).toUpperCase() ?? "C";

  return (
    <>
      <Screen
        navTitle="Emergency card"
        navSubtitle="Keep this visible during your shift"
        avatarInitials={initials}
        showMenu
        onMenuPress={() => setDrawerOpen(true)}
      >
        {loading ? (
          <LoadingState />
        ) : error ? (
          <Card padding="md" style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <SecondaryButton
              label="Back to welcome"
              onPress={() => router.replace("/(caregiver)/welcome")}
            />
          </Card>
        ) : card ? (
          <EmergencyCardView
            card={card}
            emptyMessage="The parent hasn't written an emergency card yet. Ask them to fill it in from their Aasra app."
          />
        ) : null}
      </Screen>

      <CaregiverDrawerMenu visible={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  errorCard: { backgroundColor: colors.dangerLight, gap: spacing.md },
  errorText: { ...typography.body, color: colors.danger },
});
