import { Image, StyleSheet, useWindowDimensions, type ImageStyle, type StyleProp } from "react-native";

const sources = {
  light: require("../../assets/brand/logo-wordmark-light.png"),
  dark: require("../../assets/brand/logo-wordmark-dark.png"),
} as const;

/** Width / height of logo-wordmark-*.svg (viewBox 456×120). */
export const wordmarkAspect = 456 / 120;

export function wordmarkSize(screenWidth: number) {
  const height = screenWidth < 420 ? 30 : screenWidth < 900 ? 36 : 44;
  const width = Math.min(height * wordmarkAspect, Math.max(148, screenWidth - 48));
  return { width, height: width / wordmarkAspect };
}

export function Wordmark({ variant, style }: { variant: "light" | "dark"; style?: StyleProp<ImageStyle> }) {
  const { width } = useWindowDimensions();
  const display = wordmarkSize(width);
  return (
    <Image
      accessibilityLabel="Happengo"
      accessible
      alt="Happengo"
      resizeMode="contain"
      source={sources[variant]}
      style={[styles.image, { width: display.width, height: display.height }, style]}
    />
  );
}

const styles = StyleSheet.create({
  image: { maxWidth: "100%" },
});
