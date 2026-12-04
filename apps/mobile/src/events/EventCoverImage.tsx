import { useState, type ReactNode } from "react";
import { Image, StyleSheet } from "react-native";
import { CoverPlaceholder } from "@/theme/ui";

export function EventCoverImage({ uri, tag, onExpired, resizeMode = "cover", placeholder }: {
  uri?: string | null;
  placeholder?: ReactNode;
  tag?: string | null;
  onExpired?: () => void;
  resizeMode?: "cover" | "contain";
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  if (!uri || failedUri === uri) return placeholder ?? <CoverPlaceholder tag={tag} />;

  return <Image source={{ uri }} resizeMode={resizeMode} style={styles.image} onError={() => {
    setFailedUri(uri);
    try {
      const expiry = new URL(uri, "https://happengo.app").searchParams.get("se");
      if (expiry && Date.parse(expiry) <= Date.now()) onExpired?.();
    } catch {
      // The placeholder is already visible for an invalid image URI.
    }
  }} />;
}

const styles = StyleSheet.create({
  image: { width: "100%", height: "100%" },
});
