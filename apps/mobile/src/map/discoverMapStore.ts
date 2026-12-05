import type { HappengoMapProps, MapFocus, MapMarker, MapPoint } from "./types";
import { DEFAULT_MAP_VIEW, type SavedMapView } from "./mapView";

export type DiscoverMapHandlers = {
  onMapPress?: HappengoMapProps["onMapPress"];
  onMapIdle?: HappengoMapProps["onMapIdle"];
  onMarkerPress?: (id: string, point: MapPoint) => void;
  onMarkerPositionChange?: (point: MapPoint) => void;
  onUserMove?: (active: boolean) => void;
};

export type DiscoverMapSnapshot = {
  view: SavedMapView | null;
  currentView: SavedMapView | null;
  overlayOpen: boolean;
  markers: MapMarker[];
  focus: MapFocus | null;
  selectedMarkerId: string | null;
  detailPlaceEventIds: readonly string[];
  navigationInset: { bottom: number; right: number } | null;
  largeZoomControls: boolean;
  controlsHidden: boolean;
  /** True after the map style has loaded. The first-run tour waits on this. */
  ready: boolean;
  /** A pin in map-view pixels, for native spotlight placement. */
  pinPoint: MapPoint | null;
  listOpen: boolean;
};

const listeners = new Set<() => void>();

let snapshot: DiscoverMapSnapshot = {
  view: DEFAULT_MAP_VIEW,
  currentView: null,
  overlayOpen: false,
  markers: [],
  focus: null,
  selectedMarkerId: null,
  detailPlaceEventIds: [],
  navigationInset: null,
  largeZoomControls: false,
  controlsHidden: false,
  ready: false,
  pinPoint: null,
  listOpen: false,
};

export const discoverMapHandlers: DiscoverMapHandlers = {};

export const discoverMapStore = {
  getSnapshot: () => snapshot,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  set(patch: Partial<DiscoverMapSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  },
};
