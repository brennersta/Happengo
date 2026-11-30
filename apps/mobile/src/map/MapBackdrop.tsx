import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Map } from "@/map/Map";
import { mapStyleUrl } from "@/map/config";
import { DEFAULT_MAP_VIEW, type SavedMapView } from "@/map/mapView";
import { readSavedMapView } from "@/map/mapViewStorage";

/** Non-interactive map using the same component, style, and last Discover view. */
export function MapBackdrop() {
  const [view, setView] = useState<SavedMapView | null>(null);

  useEffect(() => {
    let active = true;
    void readSavedMapView().then((saved) => {
      if (active) setView(saved ?? DEFAULT_MAP_VIEW);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="map-backdrop"
    >
      {view ? (
        <Map center={view.center} interactive={false} markers={[]} styleUrl={mapStyleUrl()} zoom={view.zoom} />
      ) : null}
    </View>
  );
}
