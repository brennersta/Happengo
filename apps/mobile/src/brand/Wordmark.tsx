import { Image, StyleSheet, useWindowDimensions, type ImageStyle, type StyleProp } from "react-native";

const sources = {
  light: require("../../assets/brand/logo-wordmark-light.png"),
  dark: require("../../assets/brand/logo-wordmark-dark.png"),
} as const;

/** Width / height of logo-wordmark-*.svg (viewBox 456×120). */
export const wordmarkAspect = 456 / 120;

export function Wordmark({ variant, style }: { variant: "light" | "dark"; style?: StyleProp<ImageStyle> }) {
  const { width } = useWindowDimensions();
  const height = width < 420 ? 30 : width < 900 ? 36 : 44;
  const displayWidth = Math.min(height * wordmarkAspect, Math.max(148, width - 48));
  return (
    <Image
      accessibilityLabel="Happengo"
      accessible
      alt="Happengo"
      resizeMode="contain"
      source={sources[variant]}
      style={[styles.image, { width: displayWidth, height: displayWidth / wordmarkAspect }, style]}
    />
  );
}

const styles = StyleSheet.create({
  image: { maxWidth: "100%" },
});
