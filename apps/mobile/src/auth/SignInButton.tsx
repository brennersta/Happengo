import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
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
            onSignedIn?.();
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
    error: { color: theme.danger, fontSize: 13, lineHeight: 18 },
    button: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: theme.primary, paddingHorizontal: 16, marginTop: 8 },
    buttonText: { color: theme.onPrimary, fontSize: 15, fontWeight: "700" },
    disabled: { opacity: 0.5 },
  });
}
