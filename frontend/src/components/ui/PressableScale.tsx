import { Pressable, PressableProps, StyleProp, ViewStyle } from "react-native";
import { motion } from "@/constants/theme";

type Props = PressableProps & {
  style?: StyleProp<ViewStyle>;
};

export function PressableScale({ children, style, disabled, ...rest }: Props) {
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      style={({ pressed }) => [
        style,
        pressed && !disabled
          ? { opacity: motion.pressOpacity, transform: [{ scale: motion.pressScale }] }
          : null,
      ]}
    >
      {children}
    </Pressable>
  );
}
