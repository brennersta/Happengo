import { useEffect, useSyncExternalStore } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { usePathname } from "expo-router";
import { Map } from "@/map/Map";
import { mapStyleUrl } from "@/map/config";
import { discoverMapHandlers, discoverMapStore } from "@/map/discoverMapStore";
import { popupPresence } from "@/navigation/popupPresence";

/** One Discover map for the whole app. Popups and tab changes do not remount it. */
export function DiscoverMapHost() {
  const path = usePathname();
  const snap = useSyncExternalStore(discoverMapStore.subscribe, discoverMapStore.getSnapshot, discoverMapStore.getSnapshot);
  const popupOpen = useSyncExternalStore(popupPresence.subscribe, popupPresence.getSnapshot, () => false);
  const plainMap = path === "/" || path === "/index";

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const passThrough = () => {
      if (document.querySelector("dialog:modal")) return;
      const canvas = document.querySelector("canvas.maplibregl-canvas");
      if (!(canvas instanceof HTMLElement)) return;
      const map = canvas.closest(".maplibregl-map");
      if (!map) return;
      let guard = 0;
      let hit = document.elementFromPoint(Math.round(window.innerWidth / 2), Math.round(window.innerHeight / 2));
      while (hit instanceof HTMLElement && guard < 16 && hit !== document.body && hit !== document.documentElement && !map.contains(hit) && !hit.contains(canvas)) {
        if (hit.closest("[data-discover-chrome],[data-tab-bar],[data-map-popup],[data-discover-tour],dialog")) break;
        hit.style.pointerEvents = "none";
        hit = document.elementFromPoint(Math.round(window.innerWidth / 2), Math.round(window.innerHeight / 2));
        guard += 1;
      }
    };
    passThrough();
    const timer = window.setInterval(passThrough, plainMap ? 400 : 1000);
    return () => window.clearInterval(timer);
  }, [plainMap]);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {snap.view ? (
        <Map
          center={snap.view.center}
          controlsHidden={snap.controlsHidden || popupOpen || !plainMap}
          focus={snap.focus}
          largeZoomControls={snap.largeZoomControls}
          markers={snap.markers}
          navigationInset={snap.navigationInset}
          onMapPress={(point) => { if (plainMap) discoverMapHandlers.onMapPress?.(point); }}
          onMapIdle={(bounds, zoom, camera) => discoverMapHandlers.onMapIdle?.(bounds, zoom, camera)}
          onMarkerPositionChange={(point) => discoverMapHandlers.onMarkerPositionChange?.(point)}
          onMarkerPress={(id, point) => discoverMapHandlers.onMarkerPress?.(id, point)}
          onPinPoint={(point) => discoverMapStore.set({ pinPoint: point })}
          onReady={() => discoverMapStore.set({ ready: true })}
          onUserMove={(active) => discoverMapHandlers.onUserMove?.(active)}
          selectedMarkerId={snap.selectedMarkerId}
          styleUrl={mapStyleUrl()}
          zoom={snap.view.zoom}
        />
      ) : null}
    </View>
  );
}
