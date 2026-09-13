import { StyleSheet, Text, TextProps } from "react-native";
import { colors, spacing, typography } from "@/constants/theme";

type Props = TextProps & {
  title: string;
  spaced?: boolean;
};

export function SectionHeader({ title, spaced, style, ...rest }: Props) {
  return (
    <Text {...rest} style={[styles.title, spaced && styles.spaced, style]}>
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.h3,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  spaced: {
    marginTop: spacing.lg,
  },
});
