import { StyleSheet, View } from "react-native";
import { Chip } from "@/components/ui/Chip";
import { spacing } from "@/constants/theme";

type Item = { key: string; label: string };

type Props = {
  items: Item[];
  selectedKey: string;
  onSelect: (key: string) => void;
};

export function ChipGroup({ items, selectedKey, onSelect }: Props) {
  return (
    <View style={styles.row}>
      {items.map((item) => (
        <Chip
          key={item.key}
          label={item.label}
          selected={item.key === selectedKey}
          onPress={() => onSelect(item.key)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    alignItems: "center",
  },
});
