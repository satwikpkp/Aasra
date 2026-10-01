/**
 * CaregiverWelcomeScreen — manual token entry fallback.
 *
 * This screen is shown when:
 *   a) The caregiver opens the app without a deep link (types in URL manually)
 *   b) The token segment from the deep link is missing for any reason
 *
 * Normal deep link flow bypasses this screen entirely via (caregiver)/c/[token].tsx.
 * If a full shift session is already stored, the caregiver layout skips this
 * screen and opens the dashboard.
 */
import Ionicons from "@/components/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IllustrationHero } from "@/components/ui/IllustrationHero";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { TextField } from "@/components/ui/TextField";
import { useSession } from "@/context/SessionContext";
import { api } from "@/services/api";
import { caregiverAccessMessage, normalizeCaregiverToken } from "@/services/caregiverAccess";
import { colors, spacing, typography } from "@/constants/theme";

export default function CaregiverWelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { setCaregiverShift, setRole } = useSession();
  const [name, setName] = useState("");
  const [token, setToken] = useState("");       // empty — caregiver must paste their real token
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const goBack = () => {
    setRole("none");
    router.replace("/(auth)/login");
  };

  const enter = async () => {
    const inviteToken = normalizeCaregiverToken(token);
    const nameError = !name.trim() ? "Please enter your name." : null;
    const tokenError = !inviteToken
      ? "Please paste the care link token from the parent."
      : null;
    if (nameError || tokenError) {
      setError(nameError ?? tokenError);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      // Validate token AND register caregiver name on the backend in one step.
      // This throws a descriptive error if the token is invalid or revoked.
      const session = await api.caregiverSession(inviteToken, name.trim());
      setCaregiverShift(inviteToken, session.session_token, name.trim());
      router.replace("/(caregiver)/(tabs)/home");
    } catch (err: any) {
      setError(caregiverAccessMessage(err, "Could not start this shift. Ask the parent for a new link."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.kav}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View
        style={[
          styles.screen,
          { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg },
        ]}
      >
        {/* Back to login */}
        <Pressable onPress={goBack} style={styles.backBtn} hitSlop={12}>
          <Ionicons name="arrow-back-outline" size={20} color={colors.textSecondary} />
          <Text style={styles.backText}>Back to login</Text>
        </Pressable>

        <IllustrationHero
          icon="hand-left-outline"
          title="You're covering a shift"
          subtitle="Enter your name and paste the care link the parent shared. This starts one shift. You can read care information but cannot change it."
        />

        <View style={styles.form}>
          <TextField
            label="Your name"
            value={name}
            onChangeText={(value) => {
              setName(value);
              setError(null);
            }}
            placeholder="e.g. Sam"
            error={!name.trim() && error?.includes("name") ? error : undefined}
          />
          <TextField
            label="Care link token"
            value={token}
            onChangeText={(value) => {
              setToken(value);
              setError(null);
            }}
            placeholder="Paste token from parent's shared link"
            autoCapitalize="none"
            autoCorrect={false}
            hint="Paste the token or the last part of the careloop://c/… link. Do not screenshot or forward it."
            error={!token.trim() && error?.includes("token") ? error : undefined}
          />

          {error && name.trim() && token.trim() ? <Text style={styles.error}>{error}</Text> : null}

          <Text style={styles.privacy}>
            This access is for one shift. You can read care information. You cannot change the parent&apos;s records.
          </Text>

          <PrimaryButton
            label={submitting ? "Verifying…" : "Enter shift"}
            onPress={enter}
            icon={
              submitting
                ? <ActivityIndicator size="small" color={colors.white} />
                : <Ionicons name="arrow-forward" size={18} color={colors.white} />
            }
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  kav: { flex: 1, backgroundColor: colors.background },
  screen: {
    flex: 1,
    paddingHorizontal: spacing.md,
    justifyContent: "space-between",
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
    paddingVertical: spacing.sm,
  },
  backText: { ...typography.bodySmall, color: colors.textSecondary },
  form: { width: "100%", maxWidth: 460, alignSelf: "center", gap: spacing.md },
  error: {
    ...typography.bodySmall,
    color: colors.danger,
    textAlign: "center",
  },
  privacy: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: "center",
  },
});
