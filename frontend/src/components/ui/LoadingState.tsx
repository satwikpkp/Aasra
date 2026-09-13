import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Card } from "@/components/ui/Card";
import { colors } from "@/constants/theme";

type Props = {
  minHeight?: number;
};

export function LoadingState({ minHeight = 80 }: Props) {
  return (
    <Card soft padding="md" style={[styles.card, { minHeight }]}>
      <ActivityIndicator color={colors.primary} />
    </Card>
  );
}

export function FullScreenLoading() {
  return (
    <View style={styles.fullScreen}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    justifyContent: "center",
  },
  fullScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
});
