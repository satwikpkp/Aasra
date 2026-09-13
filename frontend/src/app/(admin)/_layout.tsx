import { Redirect, Stack, useSegments } from "expo-router";
import { FullScreenLoading } from "@/components/ui/LoadingState";
import { useSession } from "@/context/SessionContext";

export default function AdminLayout() {
  const session = useSession();
  const segments = useSegments() as string[];
  const onCreateProfile = segments.includes("create-profile");

  if (!session.sessionReady) {
    return <FullScreenLoading />;
  }

  if (!session.hasOnboarded) {
    return <Redirect href="/onboarding" />;
  }

  if (session.role === "caregiver") {
    const href =
      session.caregiverToken && session.caregiverSessionToken && session.caregiverName
        ? "/(caregiver)/(tabs)/home"
        : "/(caregiver)/welcome";
    return <Redirect href={href} />;
  }

  if (!session.firebaseUser) {
    return <Redirect href="/(auth)/login" />;
  }

  if (!session.profileId && !onCreateProfile) {
    return <Redirect href="/(admin)/create-profile" />;
  }

  if (session.profileId && onCreateProfile) {
    return <Redirect href="/(admin)" />;
  }

  return (
    <Stack screenOptions={{ headerShown: false, animation: "none" }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="memory" />
      <Stack.Screen name="links" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="create-profile" />
      <Stack.Screen name="handover" />
      <Stack.Screen name="chat" />
      <Stack.Screen name="emergency" />
      <Stack.Screen name="upload" />
    </Stack>
  );
}
