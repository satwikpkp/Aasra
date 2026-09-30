import Ionicons from "@/components/Ionicons";
import { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import { ActionTile } from "@/components/ActionTile";
import { ProfileSummary } from "@/components/ProfileSummary";
import { HandoverBriefing } from "@/components/HandoverBriefing";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { Screen } from "@/components/ui/Screen";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { useSession } from "@/context/SessionContext";
import { api, type HandoverPayload, type WorkspaceSummary } from "@/services/api";
import { colors, iconSize } from "@/constants/theme";

export default function AdminHomeScreen() {
  const { profileId, profileName, firebaseUser } = useSession();
  const [handover, setHandover] = useState<HandoverPayload | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!profileId || !firebaseUser) return;
    setLoading(true);
    try {
      const [summary, briefing] = await Promise.allSettled([
        api.getWorkspace(profileId, firebaseUser.uid),
        api.getHandover(profileId, firebaseUser.uid),
      ]);
      setWorkspace(summary.status === "fulfilled" ? summary.value : null);
      setHandover(briefing.status === "fulfilled" ? briefing.value : null);
    } finally {
      setLoading(false);
    }
  }, [profileId, firebaseUser]);

  useEffect(() => {
    void load();
  }, [load]);

  const displayName = workspace?.name || profileName || "your child";

  return (
    <Screen navTitle={`Hi, ${displayName}'s parent`}>
      {workspace ? (
        <ProfileSummary summary={workspace} />
      ) : loading ? (
        <LoadingState />
      ) : (
        <EmptyState message="Could not load the care profile summary. Open the workspace to retry." />
      )}

      <SectionHeader title="Shift handover preview" />
      {loading ? (
        <LoadingState />
      ) : handover ? (
        <>
          <HandoverBriefing handover={handover} compact />
          {!handover.has_facts ? (
            <SecondaryButton
              label="Add saved facts"
              onPress={() => router.push("/(admin)/memory")}
              icon={<Ionicons name="add-outline" size={iconSize.md} color={colors.text} />}
            />
          ) : (
            <PrimaryButton
              label="View full handover"
              onPress={() => router.push("/(admin)/handover")}
              icon={<Ionicons name="arrow-forward" size={iconSize.md} color={colors.white} />}
            />
          )}
        </>
      ) : (
        <EmptyState message="No care information yet. Add saved facts to generate a handover." />
      )}

      <SectionHeader title="Quick actions" spaced />
      <ActionTile
        icon="albums-outline"
        title="Care workspace"
        subtitle="Find, filter, and edit saved facts"
        onPress={() => router.push("/(admin)/memory")}
      />
      <ActionTile
        icon="chatbubble-outline"
        title="Ask the care assistant"
        subtitle="Test answers from saved care facts"
        onPress={() => router.push("/(admin)/chat")}
      />
      <ActionTile
        icon="link-outline"
        title="Share caregiver link"
        subtitle="Generate or revoke access"
        onPress={() => router.push("/(admin)/links")}
      />
      <ActionTile
        icon="medkit-outline"
        title="Emergency card"
        subtitle="Allergies, meds, contacts"
        onPress={() => router.push("/(admin)/emergency")}
      />
    </Screen>
  );
}
