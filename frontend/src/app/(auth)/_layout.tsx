import { Redirect, Stack } from "expo-router";
import { FullScreenLoading } from "@/components/ui/LoadingState";
import { getPostOnboardingHref, useSession } from "@/context/SessionContext";

export default function AuthLayout() {
  const session = useSession();

  if (!session.sessionReady) {
    return <FullScreenLoading />;
  }

  if (!session.hasOnboarded) {
    return <Redirect href="/onboarding" />;
  }

  // Signed-in parents skip login/signup. Caregiver mode stays on auth so
  // "Back to login" can recover without bouncing into the parent dashboard.
  if (session.firebaseUser && session.role !== "caregiver") {
    return <Redirect href={getPostOnboardingHref(session)} />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
