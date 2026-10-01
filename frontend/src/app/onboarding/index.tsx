import Ionicons from "@/components/Ionicons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IllustrationHero } from "@/components/ui/IllustrationHero";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { ProgressDots } from "@/components/ui/ProgressDots";
import { SecondaryButton } from "@/components/ui/SecondaryButton";
import { useSession } from "@/context/SessionContext";
import { colors, spacing, typography } from "@/constants/theme";

const SLIDES = [
  {
    icon: "sparkles-outline" as const,
    title: "Care that remembers",
    subtitle:
      "Build a living memory of allergies, medications, routines, and emergency instructions — updated by voice or text.",
  },
  {
    icon: "link-outline" as const,
    title: "Share in one tap",
    subtitle:
      "Caregivers open a link — no account, no signup. Instant access to what they need for the shift.",
  },
  {
    icon: "document-text-outline" as const,
    title: "Smart shift handover",
    subtitle:
      "Every shift starts with a natural briefing pulled from your care memory — the demo centerpiece.",
  },
];

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { completeOnboarding, onboardingStep, setOnboardingStep } = useSession();
  const step = onboardingStep;
  const slide = SLIDES[step] ?? SLIDES[0];
  const isLast = step === SLIDES.length - 1;

  const finish = () => {
    completeOnboarding();
    router.replace("/(auth)/login");
  };

  const goNext = () => {
    setOnboardingStep(Math.min(step + 1, SLIDES.length - 1));
  };

  const goBack = () => {
    setOnboardingStep(Math.max(step - 1, 0));
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg }]}>
      {step > 0 ? (
        <Pressable onPress={goBack} style={styles.backBtn} hitSlop={12}>
          <Ionicons name="arrow-back-outline" size={20} color={colors.textSecondary} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      ) : (
        <View style={styles.backPlaceholder} />
      )}

      <View style={styles.hero}>
        <IllustrationHero icon={slide.icon} title={slide.title} subtitle={slide.subtitle} />
      </View>

      <View style={styles.footer}>
        <ProgressDots total={SLIDES.length} current={step} />
        <View style={styles.actions}>
          {isLast ? (
            <PrimaryButton label="Get started" onPress={finish} />
          ) : (
            <PrimaryButton
              label="Continue"
              onPress={goNext}
              icon={<Ionicons name="arrow-forward" size={18} color={colors.white} />}
            />
          )}
          {!isLast ? (
            <SecondaryButton label="Skip" onPress={finish} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.md,
    justifyContent: "space-between",
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  backPlaceholder: {
    minHeight: 44,
  },
  backText: { ...typography.bodySmall, color: colors.textSecondary },
  hero: {
    flex: 1,
    justifyContent: "center",
  },
  footer: {
    gap: spacing.lg,
  },
  actions: {
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    gap: spacing.sm,
  },
});
