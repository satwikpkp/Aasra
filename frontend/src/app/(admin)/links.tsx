import Ionicons from "@/components/Ionicons";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Share, StyleSheet, Text, View } from "react-native";
import { Badge } from "@/components/ui/Badge";
import { Callout } from "@/components/ui/Callout";
import { Card } from "@/components/ui/Card";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { Screen } from "@/components/ui/Screen";
import { useSession } from "@/context/SessionContext";
import { api, type CaregiverLink } from "@/services/api";
import { maskInviteToken } from "@/services/caregiverAccess";
import { colors, radius, spacing, typography } from "@/constants/theme";

type BadgeTone = "success" | "primary" | "warning" | "danger" | "muted";

function formatWhen(value: string | null | undefined): string {
  if (!value) return "Not yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString();
}

function statusLabel(status: string, caregiverName: string | null): { label: string; tone: BadgeTone } {
  if (status === "revoked") return { label: "Revoked", tone: "danger" };
  if (status === "expired") return { label: "Expired", tone: "warning" };
  if (status === "in_use" || caregiverName) return { label: "In use", tone: "success" };
  return { label: "Unused", tone: "primary" };
}

export default function LinksScreen() {
  const { profileId, profileName, firebaseUser } = useSession();
  const [links, setLinks] = useState<CaregiverLink[]>([]);
  const [freshSecrets, setFreshSecrets] = useState<Record<string, { token: string; url: string }>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [pendingRevokeId, setPendingRevokeId] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadLinks = useCallback(async () => {
    if (!profileId || !firebaseUser?.uid) return;
    try {
      const data = await api.listLinks(profileId, firebaseUser.uid);
      setLinks(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load caregiver access.");
    } finally {
      setLoading(false);
    }
  }, [profileId, firebaseUser?.uid]);

  useEffect(() => {
    void loadLinks();
    intervalRef.current = setInterval(() => {
      void loadLinks();
    }, 8_000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [loadLinks]);

  const generateLink = async () => {
    if (!profileId || !firebaseUser?.uid || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const link = await api.createLink(profileId, firebaseUser.uid);
      setLinks((prev) => [link, ...prev.filter((item) => item.link_id !== link.link_id)]);
      if (link.token && link.url) {
        setFreshSecrets((prev) => ({ ...prev, [link.link_id]: { token: link.token as string, url: link.url as string } }));
      }
      setConfirmCreate(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create a caregiver link.");
    } finally {
      setGenerating(false);
    }
  };

  const confirmRevoke = async () => {
    if (!profileId || !firebaseUser?.uid || !pendingRevokeId) return;
    setRevoking(true);
    setError(null);
    try {
      await api.revokeLink(profileId, firebaseUser.uid, pendingRevokeId);
      setLinks((prev) =>
        prev.map((link) =>
          link.link_id === pendingRevokeId ? { ...link, status: "revoked" } : link,
        ),
      );
      setFreshSecrets((prev) => {
        const next = { ...prev };
        delete next[pendingRevokeId];
        return next;
      });
      setPendingRevokeId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not revoke this link.");
    } finally {
      setRevoking(false);
    }
  };

  const shareLink = async (link: CaregiverLink) => {
    const secret = freshSecrets[link.link_id];
    if (!secret) return;
    // On the website, copy only the token because the caregiver welcome screen
    // asks them to paste the token. Native builds share the app deep link.
    const message = `Aasra shift link for ${profileName}\n${secret.url}\nThis link lets a caregiver view handover, chat, and the emergency card. It does not let them change care records.`;
    if (Platform.OS === "web") {
      try {
        await navigator.clipboard.writeText(secret.token);
        setCopied(link.link_id);
        setTimeout(() => setCopied(null), 2000);
      } catch {
        setError("Could not copy the link. Share it from another device if needed.");
      }
    } else {
      try {
        await Share.share({ message });
      } catch {
        // user dismissed share sheet
      }
    }
  };

  return (
    <Screen navTitle="Caregiver access" navSubtitle="Invite, review, and revoke shift access">
      <Card padding="md" style={styles.privacyCard} accessibilityLabel="Caregiver permission explanation">
        <Text style={styles.privacyTitle}>What a caregiver can access</Text>
        <Text style={styles.privacyBody}>
          A shift link lets a caregiver read the handover, ask the care assistant, and view the emergency card. They cannot add memories, upload records, or edit the emergency card.
        </Text>
        <Text style={styles.privacyBody}>
          The full invite is shown once so you can share it. After that, this screen only shows a masked preview. Access expires automatically, and revoke ends the shift on the next request.
        </Text>
      </Card>

      {confirmCreate ? (
        <Card padding="md" style={styles.confirmCard} accessibilityLabel="Confirm creating caregiver access">
          <Text style={styles.confirmTitle}>Create a caregiver link?</Text>
          <Text style={styles.confirmBody}>
            Anyone with this link can start one shift for {profileName || "this profile"} until it expires or you revoke it. Generate only for someone you trust.
          </Text>
          <View style={styles.actions}>
            <SecondaryButton compact label="Cancel" onPress={() => setConfirmCreate(false)} disabled={generating} />
            <PrimaryButton
              label={generating ? "Generating…" : "I understand — create link"}
              onPress={() => void generateLink()}
            />
          </View>
        </Card>
      ) : (
        <PrimaryButton
          label="Generate new link"
          onPress={() => {
            setError(null);
            setConfirmCreate(true);
          }}
          icon={<Ionicons name="add-outline" size={18} color={colors.white} />}
        />
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Callout
        icon="shield-checkmark-outline"
        message="Portfolio demo: caregiver access is scoped, expiring, and revocable. Aasra does not give caregivers a parent account."
      />

      <Text style={styles.sectionTitle}>Access records</Text>

      {pendingRevokeId ? (
        <Card padding="md" style={styles.confirmCard} accessibilityLabel="Confirm revoke caregiver access">
          <Text style={styles.confirmTitle}>Revoke this access now?</Text>
          <Text style={styles.confirmBody}>
            The caregiver will lose handover, chat, and emergency access on their next request. This cannot be undone — generate a new link if they still need a shift.
          </Text>
          <View style={styles.actions}>
            <SecondaryButton compact label="Keep access" onPress={() => setPendingRevokeId(null)} disabled={revoking} />
            <SecondaryButton
              compact
              label={revoking ? "Revoking…" : "Revoke access"}
              onPress={() => void confirmRevoke()}
              disabled={revoking}
            />
          </View>
        </Card>
      ) : null}

      {loading ? (
        <Card soft padding="md" style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </Card>
      ) : links.length === 0 ? (
        <Card soft padding="md">
          <Text style={styles.empty}>No caregiver access yet. Generate a link after you review the permissions above.</Text>
        </Card>
      ) : (
        links.map((link) => {
          const badge = statusLabel(link.status, link.caregiver_name);
          const secret = freshSecrets[link.link_id];
          const preview = link.token_preview || maskInviteToken(secret?.token);
          const canShare = Boolean(secret) && link.status !== "revoked" && link.status !== "expired";
          const canRevoke = link.status !== "revoked";
          return (
            <Card key={link.link_id} style={styles.linkCard} padding="md">
              <View style={styles.linkHeader}>
                <View style={styles.linkIcon}>
                  <Ionicons name="link-outline" size={18} color={colors.primary} />
                </View>
                <View style={styles.linkText}>
                  <Text style={styles.linkTitle}>
                    {link.caregiver_name ?? "Unused — awaiting caregiver"}
                  </Text>
                  <Text style={styles.linkToken} numberOfLines={1}>
                    Invite {preview}
                  </Text>
                </View>
                <Badge label={badge.label} tone={badge.tone} />
              </View>
              <View style={styles.meta}>
                <Text style={styles.metaText}>Created {formatWhen(link.created_at)}</Text>
                <Text style={styles.metaText}>Expires {formatWhen(link.expires_at)}</Text>
                <Text style={styles.metaText}>Last used {formatWhen(link.last_used_at)}</Text>
              </View>
              {secret ? (
                <Text style={styles.shareHint}>
                  {Platform.OS === "web"
                    ? "Copy and share this token now. It will not be shown again after you leave this screen."
                    : "Share this link now. The full invite will not be shown again after you leave this screen."}
                </Text>
              ) : null}
              <View style={styles.actions}>
                {canShare ? (
                  <SecondaryButton
                    compact
                    label={copied === link.link_id ? "Copied!" : Platform.OS === "web" ? "Copy token" : "Share"}
                    onPress={() => void shareLink(link)}
                    icon={<Ionicons name="share-outline" size={16} color={colors.text} />}
                  />
                ) : null}
                {canRevoke ? (
                  <SecondaryButton
                    compact
                    label="Revoke"
                    onPress={() => setPendingRevokeId(link.link_id)}
                    icon={<Ionicons name="close-circle-outline" size={16} color={colors.danger} />}
                  />
                ) : null}
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  privacyCard: { gap: spacing.sm, backgroundColor: colors.primaryLight },
  privacyTitle: { ...typography.h3, color: colors.text },
  privacyBody: { ...typography.bodySmall, color: colors.textSecondary },
  confirmCard: { backgroundColor: colors.warningLight, gap: spacing.md },
  confirmTitle: { ...typography.h3, color: colors.text },
  confirmBody: { ...typography.bodySmall, color: colors.textSecondary },
  sectionTitle: { ...typography.h3, color: colors.text },
  empty: { ...typography.body, color: colors.textSecondary },
  error: { ...typography.bodySmall, color: colors.danger },
  center: { alignItems: "center", justifyContent: "center", minHeight: 80 },
  linkCard: { gap: spacing.md },
  linkHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  linkIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  linkText: { flex: 1, gap: 2 },
  linkTitle: { ...typography.body, color: colors.text, fontWeight: "600" },
  linkToken: { ...typography.caption, color: colors.textSecondary, fontFamily: typography.numeric.fontFamily },
  meta: { gap: 2 },
  metaText: { ...typography.caption, color: colors.textMuted },
  shareHint: { ...typography.caption, color: colors.warning },
  actions: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
});
