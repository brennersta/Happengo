export type LngLat = {
  longitude: number;
  latitude: number;
};

export type MapPoint = { x: number; y: number };

export type MapBounds = { southWest: LngLat; northEast: LngLat };
export type MapMarker = {
  id: string;
  coordinate: LngLat;
  title: string;
  mainTag?: string | null;
  tagLabel?: string | null;
  happeningNow?: boolean;
  placeCount?: number;
  placeLabel?: string;
  tourPulse?: boolean;
  /** Shared start time for the welcome pin, or zero for reduced motion. */
  tourEntranceAt?: number;
  tourMarker?: boolean;
  tourHighlight?: boolean;
  verifiedLabel?: string;
  kind?: "event" | "incident";
  incidentCategory?: "fire" | "traffic_collision" | "other";
};

export type MapCamera = LngLat & { bearing: number; pitch: number };
export type MapFocus = (LngLat & { zoom?: number; bearing?: number; pitch?: number } | { panBy: MapPoint })
  & { key: number; duration?: number };

export type HappengoMapProps = {
  center: LngLat;
  zoom?: number;
  styleUrl: string;
  /** When set, zoom controls sit at this inset from the map's bottom-right corner. */
  navigationInset?: { bottom: number; right: number } | null;
  /** Phone widths enlarge the zoom buttons to a 44px target. */
  largeZoomControls?: boolean;
  /** Fades the zoom control while the phone chrome is hidden. */
  controlsHidden?: boolean;
  /** True while the user is panning or zooming, false once the gesture ends. */
  onUserMove?: (active: boolean) => void;
  /**
   * When false, the map is a backdrop: no pan, zoom, or zoom buttons.
   * Attribution stays available.
   */
  interactive?: boolean;
  markers?: MapMarker[];
  focus?: MapFocus | null;
  selectedMarkerId?: string | null;
  onMarkerPress?: (id: string, point: MapPoint) => void;
  onMarkerPositionChange?: (point: MapPoint) => void;
  onMapIdle?: (bounds: MapBounds, zoom: number, camera: MapCamera) => void;
  onMapPress?: (coordinate: LngLat) => void;
  /** Fires when the map style has loaded and can be seen. */
  onReady?: () => void;
  /** Screen position of one real pin, relative to the map view. */
  onPinPoint?: (point: MapPoint | null) => void;
};
