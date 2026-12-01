import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useThemedStyles } from "./ThemeProvider";
import type { Palette } from "./theme";

type ToastMessage = { message: string; detail?: string };

export function useToast() {
  const [toast, setToast] = useState<ToastMessage>();
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(undefined), 4500);
    return () => clearTimeout(timeout);
  }, [toast]);
  return { toast, showToast: (message: string, detail?: string) => setToast({ message, detail }) };
}

export function Toast({ toast }: { toast?: ToastMessage }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View pointerEvents="none" style={styles.host} accessibilityLiveRegion="polite">
      {toast && (
        <View accessibilityRole="alert" style={styles.card}>
          <Text style={styles.message}>{toast.message}</Text>
          {toast.detail && <Text style={styles.detail}>{toast.detail}</Text>}
        </View>
      )}
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    host: { position: "absolute", bottom: 12, left: 12, right: 12, alignItems: "center", zIndex: 2 },
    card: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surfaceRaised, ...theme.shadow },
    message: { color: theme.ink, fontSize: 16, fontWeight: "700" },
    detail: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  });
}
