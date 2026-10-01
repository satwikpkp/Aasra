import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, ViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TopNav } from "@/components/ui/TopNav";
import { DrawerMenu } from "@/components/ui/DrawerMenu";
import { colors, spacing } from "@/constants/theme";

type Props = ViewProps & {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  navTitle?: string;
  navSubtitle?: string;
  showNav?: boolean;
  showMenu?: boolean;
  bottomInset?: number;
  contentMaxWidth?: number;
  avatarInitials?: string;
  /** Override the menu-button handler. When provided the built-in DrawerMenu is NOT rendered. */
  onMenuPress?: () => void;
};

export function Screen({
  children,
  scroll = true,
  padded = true,
  navTitle,
  navSubtitle,
  showNav = true,
  showMenu = true,
  bottomInset = 32,
  contentMaxWidth = 1120,
  style,
  avatarInitials: _avatarInitials,  // accepted but unused — caregiver screens pass this
  onMenuPress: externalMenuPress,
}: Props) {
  const insets = useSafeAreaInsets();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // If caller provides onMenuPress, use it; otherwise use internal admin drawer
  const menuHandler = externalMenuPress ?? (showMenu ? () => setDrawerOpen(true) : undefined);

  const content = (
    <View
      style={[
        styles.content,
        padded && styles.padded,
        { maxWidth: contentMaxWidth },
        { paddingBottom: bottomInset + insets.bottom },
        style,
      ]}
    >
      {children}
    </View>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {showNav ? (
        <TopNav
          title={navTitle}
          subtitle={navSubtitle}
          onMenuPress={menuHandler}
        />
      ) : null}
      {scroll ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
          keyboardVerticalOffset={showNav ? 60 + insets.top : insets.top}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {content}
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        content
      )}
      {/* Only render the admin DrawerMenu when no external handler is given */}
      {showMenu && !externalMenuPress ? (
        <DrawerMenu visible={drawerOpen} onClose={() => setDrawerOpen(false)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  scrollContent: { flexGrow: 1 },
  content: {
    flex: 1,
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
    gap: spacing.md,
    paddingTop: spacing.lg,
  },
  padded: { paddingHorizontal: spacing.lg },
});
