/**
 * Logo components backed by the real image assets in /assets.
 *
 *   <Logo />      — full wordmark (icon + "Aasra" text), login / auth screens
 *   <LogoMark />  — icon only, TopNav right corner
 *
 * IMPORTANT: use relative require() paths — Metro does not honour
 * TypeScript path aliases (@/assets/*) for asset resolution.
 * These paths are relative to THIS file: src/components/Logo.tsx
 *       ../../assets/  →  frontend/assets/
 */
import { Image, StyleSheet, View, useWindowDimensions } from "react-native";

const LOGO_ICON = require("../../assets/logo_new.png");

type SharedLogoProps = {
  style?: any;
};

/**
 * Shared Logo component that handles responsive sizing
 * - desktop (>= 768px): 40x40
 * - mobile (< 768px): 32x32
 */
export function SharedLogo({ style }: SharedLogoProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const size = isDesktop ? 40 : 32;

  return (
    <Image
      source={LOGO_ICON}
      style={[
        {
          width: size,
          height: size,
          // ensure no parent flex/max-width shrinks it
          flexShrink: 0,
          maxWidth: "none" as any,
        },
        style
      ]}
      resizeMode="contain"
      accessibilityRole="image"
      accessibilityLabel="Aasra"
    />
  );
}

// For backwards compatibility with login/onboarding screens
export function Logo(props: any) {
  return <SharedLogo />;
}

// For backwards compatibility with TopNav
export function LogoMark(props: any) {
  return <SharedLogo />;
}
