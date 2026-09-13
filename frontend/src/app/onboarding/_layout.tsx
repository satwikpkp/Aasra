import { Redirect, Stack } from "expo-router";
import { FullScreenLoading } from "@/components/ui/LoadingState";
import { getPostOnboardingHref, useSession } from "@/context/SessionContext";

export default function OnboardingLayout() {
  const session = useSession();

  if (!session.sessionReady) {
    return <FullScreenLoading />;
  }

  if (session.hasOnboarded) {
    return <Redirect href={getPostOnboardingHref(session)} />;
  }

  return <Stack screenOptions={{ headerShown: false, animation: "fade" }} />;
}
