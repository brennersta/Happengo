import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { LngLat } from "@/map/types";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import type { Palette } from "@/theme/theme";
import { useAnchorRef, useTourAnchor } from "@/tour/tourAnchors";
import { MIN_QUERY_LENGTH, moveHighlight, SEARCH_DEBOUNCE_MS, searchPlaces, type GeocodePlace, type GeocodeStatus } from "./photon";

export function AddressSearch({
  center,
  value,
  onChangeText,
  onSelect,
  placeholder,
  skipSearchValue,
  fill = false,
  toolbar = false,
  minimumToolbarWidth = 280,
  includePostcode = false,
  autoFocus = false,
  pill = false,
  hint,
  countLabel,
  busy = false,
  onFocusChange,
  tourAnchor,
}: {
  center: LngLat;
  value?: string;
  onChangeText?: (value: string) => void;
  onSelect: (place: GeocodePlace) => void;
  placeholder?: string;
  skipSearchValue?: string;
  fill?: boolean;
  toolbar?: boolean;
  minimumToolbarWidth?: number;
  includePostcode?: boolean;
  autoFocus?: boolean;
  /** Phone search: rounded field with the result count inside. */
  pill?: boolean;
  hint?: string;
  countLabel?: string;
  busy?: boolean;
  onFocusChange?: (focused: boolean) => void;
  tourAnchor?: string;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [internal, setInternal] = useState("");
  const text = value ?? internal;
  const setText = onChangeText ?? setInternal;
  const [places, setPlaces] = useState<GeocodePlace[]>([]);
  const [status, setStatus] = useState<GeocodeStatus>("idle");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const centerRef = useRef(center);
  const anchorRef = useAnchorRef();
  useTourAnchor(tourAnchor, anchorRef);
  const chosenLabel = useRef<string | null>(null);
  const short = text.trim().length < MIN_QUERY_LENGTH;

  useEffect(() => {
    centerRef.current = center;
  }, [center]);

  useEffect(() => {
    const query = text.trim();
    if (query.length < MIN_QUERY_LENGTH || query === chosenLabel.current || query === skipSearchValue) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const here = centerRef.current;
      void searchPlaces({
        query,
        includePostcode,
        latitude: here.latitude,
        longitude: here.longitude,
        locale: i18n.language,
        signal: controller.signal,
      }).then((result) => {
        if (controller.signal.aborted || chosenLabel.current) return;
        setPlaces(result.places);
        setStatus(result.status);
        setHighlight(0);
        setOpen(true);
      }).catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        if (controller.signal.aborted || chosenLabel.current) return;
        setPlaces([]);
        setStatus("error");
        setOpen(true);
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, i18n.language, skipSearchValue, includePostcode]);

  function changeText(next: string) {
    if (chosenLabel.current && next.trim() !== chosenLabel.current) chosenLabel.current = null;
    setText(next);
  }

  function choose(place: GeocodePlace) {
    chosenLabel.current = place.label;
    setText(place.label);
    setPlaces([]);
    setOpen(false);
    onSelect(place);
  }

  function onKeyPress(key: string | undefined) {
    if (!open) return;
    if (key === "ArrowDown" || key === "ArrowUp") {
      setHighlight((current) => moveHighlight(current, key, places.length));
    } else if (key === "Enter" && places[highlight]) {
      choose(places[highlight]);
    } else if (key === "Escape") {
      setOpen(false);
    }
  }

  const input = (
    <TextInput
      accessibilityRole="combobox"
      accessibilityLabel={t("discover.searchLabel")}
      accessibilityState={{ expanded: open && !short }}
      value={text}
      onChangeText={changeText}
      placeholder={pill ? "" : placeholder ?? t("discover.searchPlaceholder")}
      placeholderTextColor={theme.muted}
      autoFocus={autoFocus}
      onFocus={() => onFocusChange?.(true)}
      onBlur={() => onFocusChange?.(false)}
      onKeyPress={(event) => onKeyPress(event.nativeEvent.key)}
      onSubmitEditing={() => { if (places[highlight]) choose(places[highlight]); }}
      style={[styles.input, pill && styles.pillInput]}
    />
  );

  return (
    <View ref={anchorRef} collapsable={false} pointerEvents="auto" testID={tourAnchor ? `tour-${tourAnchor}` : undefined} style={[styles.wrap, fill && styles.fill, pill && styles.pillWrap, toolbar && [styles.toolbar, { minWidth: minimumToolbarWidth }]]}>
      {pill ? (
        <View style={styles.pillField}>
          {input}
          {text.length === 0 ? (
            <View pointerEvents="none" style={styles.pillHint}>
              <Text numberOfLines={1} style={styles.pillHintText}>{hint}</Text>
              {busy ? <ActivityIndicator size="small" color={theme.muted} /> : null}
              {countLabel ? <Text numberOfLines={1} style={styles.pillCount}>{countLabel}</Text> : null}
            </View>
          ) : (
            <View style={styles.pillCountWrap}>
              {busy ? <ActivityIndicator size="small" color={theme.muted} /> : null}
              {countLabel ? <Text numberOfLines={1} style={styles.pillCount}>{countLabel}</Text> : null}
            </View>
          )}
        </View>
      ) : input}
      {open && !short ? (
        <View accessibilityRole="list" pointerEvents="auto" style={[styles.results, toolbar && styles.toolbarResults]}>
          {status === "error" ? <Text accessibilityRole="alert" style={styles.message}>{t("discover.searchError")}</Text> : null}
          {status === "empty" ? <Text style={styles.message}>{t("discover.searchNoResults")}</Text> : null}
          {places.map((place, index) => (
            <Pressable
              key={place.id}
              accessibilityRole="button"
              accessibilityState={{ selected: index === highlight }}
              onPress={() => choose(place)}
              style={[styles.option, index === highlight && styles.optionActive]}
            >
              <Text style={styles.optionText} numberOfLines={2}>{place.label}</Text>
              {place.approximate ? <Text style={styles.approximate}>{t("discover.approximatePin")}</Text> : null}
            </Pressable>
          ))}
          <Text style={styles.attribution}>{t("discover.searchAttribution")}</Text>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    wrap: { flex: 1, minWidth: 180, zIndex: 5 },
    toolbar: { flexGrow: 1, flexShrink: 1, maxWidth: 520 },
    toolbarResults: { minWidth: "100%", maxWidth: 520 },
    approximate: { color: theme.muted, fontSize: 14 },
    fill: { minWidth: 0, width: "100%" },
    pillWrap: { minWidth: 0 },
    pillField: {
      minHeight: 44,
      borderRadius: 22,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line,
      flexDirection: "row",
      alignItems: "center",
      ...theme.shadow,
    },
    pillInput: {
      flex: 1,
      minWidth: 0,
      borderWidth: 0,
      backgroundColor: "transparent",
      paddingLeft: 12,
      paddingRight: 8,
    },
    pillHint: {
      position: "absolute",
      left: 12,
      right: 10,
      top: 0,
      bottom: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    pillHintText: { flexShrink: 1, color: theme.muted, fontSize: 14, lineHeight: 20 },
    pillCountWrap: { flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 10, flexShrink: 0 },
    pillCount: { color: theme.muted, fontSize: 14, lineHeight: 20, fontWeight: "600", flexShrink: 0 },
    input: {
      minHeight: 42,
      borderRadius: 12,
      backgroundColor: theme.surface,
      paddingHorizontal: 14,
      color: theme.ink,
      fontSize: 16,
      borderWidth: 1,
      borderColor: theme.line,
    },
    results: {
      position: "absolute",
      top: 46,
      left: 0,
      right: 0,
      backgroundColor: theme.surface,
      borderRadius: 12,
      paddingVertical: 6,
      ...theme.shadow,
      zIndex: 6,
    },
    option: { paddingHorizontal: 12, paddingVertical: 8 },
    optionActive: { backgroundColor: theme.primarySubtle },
    optionText: { color: theme.ink, fontSize: 14 },
    message: { color: theme.muted, fontSize: 14, lineHeight: 20, paddingHorizontal: 12, paddingVertical: 8 },
    attribution: { color: theme.muted, fontSize: 14, lineHeight: 20, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8 },
  });
}
