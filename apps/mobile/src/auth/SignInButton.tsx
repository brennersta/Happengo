import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { rememberReturnTo, takeReturnTo } from "./returnTo";
import * as AuthSession from "expo-auth-session";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { auth, exchangeAuthorizationCode, loadDiscovery, auth0RequestConfig } from "./auth0";
import { loadAuth0Configuration } from "./auth0Config";
import { isDemoBuild } from "@/mocks/config";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import { useFocusVisible } from "@/theme/useFocusVisible";
import { focusRing, type Palette } from "@/theme/theme";

export function SignInButton({ onSignedIn }: { onSignedIn?: () => void }) {
  if (isDemoBuild()) return null;
  return <Auth0SignInButton onSignedIn={onSignedIn} />;
}

function Auth0SignInButton({ onSignedIn }: { onSignedIn?: () => void }) {
  const router = useRouter();
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const queryClient = useQueryClient();
  const focus = useFocusVisible();
  const config = useMemo(() => loadAuth0Configuration(), []);
  const [discovery, setDiscovery] = useState<AuthSession.DiscoveryDocument | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(false);
  const requestConfig = config
    ? auth0RequestConfig(config)
    : {
        clientId: "auth0-not-configured",
        scopes: ["openid"],
        redirectUri: AuthSession.makeRedirectUri({ scheme: "happengo", path: "auth/callback" }),
        usePKCE: true,
        responseType: AuthSession.ResponseType.Code,
      };
  const [request, , promptAsync] = AuthSession.useAuthRequest(requestConfig, discovery);

  useEffect(() => {
    let active = true;
    if (!config) return () => { active = false; };
    void loadDiscovery(config).then((value) => {
      if (active) setDiscovery(value);
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [config]);

  const unavailable = !config || loadError;
  const disabled = unavailable || !discovery || !request || processing;
  return (
    <>
      {unavailable ? <Text style={styles.muted}>{t(config ? "auth.discoveryError" : "auth.notConfigured")}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{t("auth.signInError")}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={() => {
          setError(false);
          setProcessing(true);
          if (Platform.OS === "web") {
            try {
              rememberReturnTo(window.sessionStorage, window.location.pathname + window.location.search);
            } catch {
              // The web popup can still sign in when storage is unavailable.
            }
          }
          void promptAsync().then(async (result) => {
            if (result.type === "error") {
              setError(true);
              return;
            }
            if (result.type !== "success" || !request?.codeVerifier || !config) return;
            const code = result.params.code;
            if (!code) {
              setError(true);
              return;
            }
            const tokens = await exchangeAuthorizationCode(code, request.codeVerifier, request.redirectUri, config);
            await auth.establishSession(tokens);
            queryClient.setQueryData(["profile-session"], true);
            let returnTo: string | undefined;
            if (Platform.OS === "web") {
              try {
                returnTo = takeReturnTo(window.sessionStorage);
              } catch {
                // Storage may be unavailable in the browser.
              }
            }
            onSignedIn?.();
            if (returnTo && returnTo !== window.location.pathname + window.location.search) {
              router.replace(returnTo as Parameters<typeof router.replace>[0]);
            }
          }).catch(() => setError(true)).finally(() => setProcessing(false));
        }}
        onFocus={focus.onFocus}
        onBlur={focus.onBlur}
        style={[styles.button, focus.focusVisible && focusRing(theme.focus), disabled && styles.disabled]}
      >
        {processing ? <ActivityIndicator color={theme.onPrimary} /> : <Text style={styles.buttonText}>{t("auth.signIn")}</Text>}
      </Pressable>
    </>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    muted: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    error: { color: theme.danger, fontSize: 14, lineHeight: 20 },
    button: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: theme.primary, paddingHorizontal: 16, marginTop: 8 },
    buttonText: { color: theme.onPrimary, fontSize: 15, fontWeight: "700" },
    disabled: { opacity: 0.5 },
  });
}
