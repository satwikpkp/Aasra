/**
 * Caregiver home dashboard — mirrors the admin home layout.
 * Shows shift status, quick action tiles to handover / chat / emergency,
 * and a "token invalid" fallback that routes back to welcome.
 */
import { useState } from "react";
import { Redirect, router } from "expo-router";
import { ActionTile } from "@/components/ActionTile";
import { Callout } from "@/components/ui/Callout";
import { CaregiverDrawerMenu } from "@/components/ui/CaregiverDrawerMenu";
import { IdentityCard } from "@/components/ui/IdentityCard";
import { Screen } from "@/components/ui/Screen";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { useSession } from "@/context/SessionContext";
import { colors } from "@/constants/theme";

export default function CaregiverHomeScreen() {
  const { caregiverName, caregiverToken, caregiverSessionToken } = useSession();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // If token is gone (revoked / cleared) send back to welcome
  if (!caregiverToken || !caregiverSessionToken) {
    return <Redirect href="/(caregiver)/welcome" />;
  }

  const displayName = caregiverName ?? "Caregiver";

  return (
    <>
      <Screen
        navTitle={`Hi, ${displayName}`}
        navSubtitle="Caregiver dashboard"
        showMenu
        onMenuPress={() => setDrawerOpen(true)}
      >
        <IdentityCard
          title={displayName}
          subtitle="Caregiver — on shift"
          badgeLabel="Active"
        />

        <SectionHeader title="Quick access" />

        <ActionTile
          icon="document-text-outline"
          title="Shift handover"
          subtitle="Urgent, pending, and watch-outs"
          onPress={() => router.push("/(caregiver)/(tabs)/handover")}
          accent={colors.primary}
        />
        <ActionTile
          icon="chatbubble-outline"
          title="Ask assistant"
          subtitle="Ask anything about the care profile"
          onPress={() => router.push("/(caregiver)/(tabs)/chat")}
          accent={colors.accent}
        />
        <ActionTile
          icon="medkit-outline"
          title="Emergency card"
          subtitle="Allergies, meds, emergency contacts"
          onPress={() => router.push("/(caregiver)/(tabs)/emergency")}
          accent={colors.danger}
        />
        <ActionTile
          icon="person-outline"
          title="My profile"
          subtitle="Your shift info"
          onPress={() => router.push("/(caregiver)/(tabs)/profile")}
          accent={colors.success}
        />

        <Callout message="Start with the shift handover — it has everything you need to begin." />
      </Screen>

      <CaregiverDrawerMenu visible={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}
