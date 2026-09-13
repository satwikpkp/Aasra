import { Redirect, Stack, useSegments } from "expo-router";
import { FullScreenLoading } from "@/components/ui/LoadingState";
import { getPostOnboardingHref, useSession } from "@/context/SessionContext";

export default function CaregiverLayout() {
  const session = useSession();
  const segments = useSegments() as string[];
  const inTabs = segments.includes("(tabs)");

  if (!session.sessionReady) {
    return <FullScreenLoading />;
  }

  if (!session.hasOnboarded) {
    return <Redirect href="/onboarding" />;
  }

  const hasShift =
    Boolean(session.caregiverToken && session.caregiverSessionToken && session.caregiverName);

  // Parent sessions cannot open caregiver tabs. Deep-link / welcome entry stays
  // available so a stored parent login does not block covering a shift.
  if (session.firebaseUser && session.role !== "caregiver" && inTabs) {
    return <Redirect href={getPostOnboardingHref(session)} />;
  }

  if (inTabs && !hasShift) {
    return <Redirect href="/(caregiver)/welcome" />;
  }

  if (segments.includes("welcome") && hasShift) {
    return <Redirect href="/(caregiver)/(tabs)/home" />;
  }

  return (
    <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="c/[token]" />
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}
