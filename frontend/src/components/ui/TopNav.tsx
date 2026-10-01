import Ionicons from "@/components/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Logo, LogoMark } from "@/components/Logo";
import { colors, iconSize, radius, spacing, touchTarget, typography } from "@/constants/theme";

type Props = {
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
  onMenuPress?: () => void;
  rightSlot?: React.ReactNode;
};

export function TopNav({
  title,
  subtitle,
  showLogo = true,
  onMenuPress,
  rightSlot,
}: Props) {
  return (
    <View style={styles.bar}>
      <View style={styles.container}>
        {/* Left — hamburger (if present) + title block */}
        <View style={styles.left}>
          {onMenuPress ? (
            <Pressable onPress={onMenuPress} style={styles.iconBtn} hitSlop={12}>
              <Ionicons name="menu-outline" size={iconSize.nav} color={colors.text} />
            </Pressable>
          ) : null}

          {(title || subtitle) ? (
            <View style={styles.titleBlock}>
              {title    ? <Text style={styles.title}    numberOfLines={1}>{title}</Text>    : null}
              {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* Right — logo mark (screens with hamburger) or full wordmark (standalone screens) */}
        <View style={styles.right}>
          {rightSlot ? rightSlot : null}
          {showLogo ? (
            onMenuPress
              ? <LogoMark size={30} />
              : <Logo height={26} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surfaceMuted,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 56,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flex: 1,
  },
  titleBlock: { flex: 1 },
  title:    { ...typography.h3, fontFamily: typography.h2.fontFamily, color: colors.text, textTransform: "capitalize" },
  subtitle: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs, textTransform: "capitalize" },
  right: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexShrink: 0,
  },
  iconBtn: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
