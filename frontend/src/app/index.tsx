import { Redirect } from "expo-router";
import { FullScreenLoading } from "@/components/ui/LoadingState";
import { getEntryHref, useSession } from "@/context/SessionContext";

export default function Index() {
  const session = useSession();
  const href = getEntryHref(session);

  if (!href) {
    return <FullScreenLoading />;
  }

  return <Redirect href={href} />;
}
