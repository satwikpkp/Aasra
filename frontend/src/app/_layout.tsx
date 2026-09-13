import * as Font from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { SessionProvider } from "@/context/SessionContext";

SplashScreen.preventAutoHideAsync();

// Font URLs from Google Fonts CDN — works on web without @expo-google-fonts packages
const THEME_FONTS = {
  "DMSans-Regular": "https://fonts.gstatic.com/s/dmsans/v17/rP2tp2ywxg089UriI5-g4vlH9VoD8CmcqZG40F9JadbnoEwAopxhTg.ttf",
  "DMSans-Medium": "https://fonts.gstatic.com/s/dmsans/v17/rP2tp2ywxg089UriI5-g4vlH9VoD8CmcqZG40F9JadbnoEwAkJxhTg.ttf",
  "DMSans-Bold": "https://fonts.gstatic.com/s/dmsans/v17/rP2tp2ywxg089UriI5-g4vlH9VoD8CmcqZG40F9JadbnoEwARZthTg.ttf",
  "PlayfairDisplay-Bold": "https://fonts.gstatic.com/s/playfairdisplay/v40/nuFvD-vYSZviVYUb_rj3ij__anPXJzDwcbmjWBN2PKeiukDQ.ttf",
  "JetBrainsMono-Medium": "https://fonts.gstatic.com/s/jetbrainsmono/v24/tDbY2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8-qxjPQ.ttf",
};

export default function RootLayout() {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    Font.loadAsync(THEME_FONTS)
      .catch(() => {
        // If font loading fails (e.g. offline), fall back to system fonts gracefully
      })
      .finally(() => {
        setLoaded(true);
        SplashScreen.hideAsync();
      });
  }, []);

  if (!loaded) {
    return null;
  }

  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, animation: "fade" }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(admin)" />
        <Stack.Screen name="(caregiver)" />
      </Stack>
    </SessionProvider>
  );
}
