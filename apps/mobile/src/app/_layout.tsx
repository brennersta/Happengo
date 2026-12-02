import "@/api/client";
import i18n, { applyDocumentLanguage, i18nReady, readSavedLocale } from "@/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useMemo, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Stack, ThemeProvider as NavigationThemeProvider } from "expo-router";
import { onDisplayNameSeeded, onStoredSessionLost } from "@/auth/auth0";
import { auth } from "@/auth";
import { SessionSignInDialog } from "@/auth/SessionSignInDialog";
import { isDemoBuild, mocksEnabled } from "@/mocks/config";
import { enableMocks } from "@/mocks/enable";
import { DiscoverMapHost } from "@/map/DiscoverMapHost";
import { AppTabBar } from "@/navigation/FloatingTabBar";
import { DiscoverTour } from "@/tour/DiscoverTour";
import { transparentNavigationTheme } from "@/navigation/navigationTheme";
import { isMapZoomTarget, webChromeCss, webViewportContent } from "@/navigation/webViewport";
import { ThemeProvider, useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});
if (!isDemoBuild()) WebBrowser.maybeCompleteAuthSession();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ HappengoNunito: require("../../assets/brand/Nunito-Bold.ttf") });
  const [queryClient] = useState(() => new QueryClient());
  useEffect(() => onStoredSessionLost(() => {
    void queryClient.resetQueries();
  }), [queryClient]);
  const [ready, setReady] = useState(!mocksEnabled());
  const [languageReady, setLanguageReady] = useState(false);
  const demo = mocksEnabled();

  useEffect(() => onDisplayNameSeeded(() => {
    void queryClient.invalidateQueries({ queryKey: ["my-profile"] });
    void queryClient.invalidateQueries({ queryKey: ["event-comments"] });
  }), [queryClient]);

  useEffect(() => {
    let active = true;
    const syncDocument = (language: string) => applyDocumentLanguage(language);
    i18n.on("languageChanged", syncDocument);
    void (async () => {
      await i18nReady;
      const locale = await readSavedLocale();
      if (locale) await i18n.changeLanguage(locale);
      syncDocument(i18n.resolvedLanguage ?? i18n.language);
      if (active) setLanguageReady(true);
    })();
    return () => {
      active = false;
      i18n.off("languageChanged", syncDocument);
    };
  }, []);

  useEffect(() => {
    if (!mocksEnabled()) return;
    let active = true;
    const timeout = setTimeout(() => {
      if (active) setReady(true);
    }, 2000);
    enableMocks()
      .then(async () => {
        if (!isDemoBuild()) return;
        await auth.establishSession({
          accessToken: "demo-session",
          refreshToken: null,
          expiresAtEpochMs: Date.now() + 24 * 60 * 60 * 1000,
        });
      })
      .catch((error: unknown) => {
        console.warn("API mocks did not start.", error);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    if (!ready || !languageReady || (!fontsLoaded && !fontError)) return;
    SplashScreen.hideAsync().catch(() => {});
  }, [ready, languageReady, fontsLoaded, fontError]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta instanceof HTMLMetaElement) meta.content = webViewportContent;
    if (!document.getElementById("happengo-web-chrome")) {
      const style = document.createElement("style");
      style.id = "happengo-web-chrome";
      style.textContent = webChromeCss;
      document.head.appendChild(style);
    }
    const blockPageZoom = (event: Event) => {
      if (isMapZoomTarget(event.target)) return;
      event.preventDefault();
    };
    document.addEventListener("gesturestart", blockPageZoom, { passive: false });
    document.addEventListener("gesturechange", blockPageZoom, { passive: false });
    return () => {
      document.removeEventListener("gesturestart", blockPageZoom);
      document.removeEventListener("gesturechange", blockPageZoom);
    };
  }, []);

  if (!ready || !languageReady || (!fontsLoaded && !fontError)) return null;

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AppShell demo={demo} />
      </QueryClientProvider>
    </ThemeProvider>
  );
}

function AppShell({ demo }: { demo: boolean }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const scheme = useTheme().scheme;
  const navigationTheme = useMemo(() => transparentNavigationTheme(scheme), [scheme]);
  return (
    <View style={styles.root}>
      {demo ? <Text accessibilityRole="text" style={styles.demoBanner}>{t("demo.notice")}</Text> : null}
      <View style={styles.stack}>
        <DiscoverMapHost />
        <View style={StyleSheet.absoluteFill}>
          <NavigationThemeProvider value={navigationTheme}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" }, animation: "fade" }} />
          </NavigationThemeProvider>
        </View>
        <AppTabBar />
      </View>
      <DiscoverTour />
      <SessionSignInDialog />
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: theme.page },
    stack: { flex: 1 },
    demoBanner: {
      backgroundColor: theme.warningSubtle,
      color: theme.warning,
      fontSize: 14, lineHeight: 20,
      fontWeight: "600",
      paddingHorizontal: 12,
      paddingVertical: 8,
      textAlign: "center",
    },
  });
}
