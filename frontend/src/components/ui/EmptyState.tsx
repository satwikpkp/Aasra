import { StyleSheet, Text } from "react-native";
import { Card } from "@/components/ui/Card";
import { colors, typography } from "@/constants/theme";

type Props = {
  message: string;
};

export function EmptyState({ message }: Props) {
  return (
    <Card soft padding="md">
      <Text style={styles.message}>{message}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  message: {
    ...typography.body,
    color: colors.textSecondary,
  },
});
