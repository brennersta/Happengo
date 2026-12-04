import Supercluster, { type ClusterFeature, type PointFeature } from "supercluster";
import type { MapMarker } from "./types";
import { CLUSTER_MARKER_COLOR, INCIDENT_MARKER_COLOR, MIXED_CLUSTER_COLOR } from "./markerStyle";

export const clusterRadiusPx = 56;
export const clusterMaxZoom = 18;

export type MarkerPointProps = {
  markerId: string;
  kind: "event" | "incident";
};

export type MarkerClusterProps = {
  events: number;
  incidents: number;
};

export type MarkerIndex = Supercluster<MarkerPointProps, MarkerClusterProps>;
export type ClusterGroup = "events" | "incidents" | "mixed";

const onClusterText = "#14213D";
const onIncidentText = "#FFFFFF";
const onNavyText = "#FFFFFF";

export function clusterGroup(events: number, incidents: number): ClusterGroup {
  if (events > 0 && incidents > 0) return "mixed";
  if (incidents > 0) return "incidents";
  return "events";
}

export function clusterColors(group: ClusterGroup): { fill: string; text: string } {
  if (group === "incidents") return { fill: INCIDENT_MARKER_COLOR, text: onIncidentText };
  if (group === "mixed") return { fill: MIXED_CLUSTER_COLOR, text: onNavyText };
  return { fill: CLUSTER_MARKER_COLOR, text: onClusterText };
}

export function createMarkerIndex(markers: readonly MapMarker[]): MarkerIndex {
  const index = new Supercluster<MarkerPointProps, MarkerClusterProps>({
    radius: clusterRadiusPx,
    maxZoom: clusterMaxZoom,
    minPoints: 2,
    map: (props) => ({
      events: props.kind === "incident" ? 0 : 1,
      incidents: props.kind === "incident" ? 1 : 0,
    }),
    reduce: (accumulated, props) => {
      accumulated.events += props.events;
      accumulated.incidents += props.incidents;
    },
  });
  index.load(markers.filter((marker) => !marker.placeCount).map(markerFeature));
  return index;
}

function markerFeature(marker: MapMarker): PointFeature<MarkerPointProps> {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [marker.coordinate.longitude, marker.coordinate.latitude] },
    properties: { markerId: marker.id, kind: marker.kind ?? "event" },
  };
}

export function markerFeatures(index: MarkerIndex, markers: readonly MapMarker[], bbox: MapBBox, zoom: number) {
  const [west, south, east, north] = bbox;
  const right = east < west ? east + 360 : east;
  const places = markers.filter(({ placeCount, coordinate: { longitude, latitude } }) =>
    placeCount && latitude >= south && latitude <= north &&
      longitude + 360 * Math.ceil((west - longitude) / 360) <= right);
  return [...index.getClusters(bbox, Math.floor(zoom)), ...places.map(markerFeature)];
}

export function markerSignature(markers: readonly MapMarker[]): string {
  return markers.map((marker) => `${marker.id}@${marker.coordinate.longitude},${marker.coordinate.latitude},${marker.kind ?? "event"},${marker.happeningNow ? 1 : 0}${marker.placeCount ? `, place ${marker.placeCount}, ${marker.placeLabel}, ${marker.title}, ${marker.tagLabel}` : ""}${marker.tourMarker ? ", demo" : ""}${marker.tourHighlight ? ", highlight" : ""}${marker.tourPulse ? ", tour" : ""}${marker.tourEntranceAt != null ? `, entrance ${marker.tourEntranceAt}` : ""}${marker.verifiedLabel ? `, ${marker.verifiedLabel}` : ""}`).join(";");
}

export function isClusterFeature(
  feature: ClusterFeature<MarkerClusterProps> | PointFeature<MarkerPointProps>,
): feature is ClusterFeature<MarkerClusterProps> {
  return Boolean(feature.properties && "cluster" in feature.properties && feature.properties.cluster);
}

export type MapBBox = [west: number, south: number, east: number, north: number];

export type ClusterTarget =
  | { type: "zoom"; zoom: number; longitude: number; latitude: number; bounds: MapBBox }
  | { type: "spread"; markerIds: string[] };

export function clusterTarget(index: MarkerIndex, clusterId: number, zoom: number): ClusterTarget {
  const expansion = index.getClusterExpansionZoom(clusterId);
  const children = index.getChildren(clusterId);
  const bounds = featureBounds(children);
  const span = Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]);
  if (expansion > index.options.maxZoom || span < 1e-7) {
    return { type: "spread", markerIds: index.getLeaves(clusterId, Number.POSITIVE_INFINITY).map((leaf) => leaf.properties.markerId) };
  }
  const [longitude, latitude] = centroid(children);
  return { type: "zoom", zoom: Math.max(expansion, Math.floor(zoom) + 1), longitude, latitude, bounds };
}

export function spiderOffsets(count: number, radius = 36): { x: number; y: number }[] {
  if (count <= 0) return [];
  if (count === 1) return [{ x: 0, y: 0 }];
  const ring = count <= 6 ? radius : radius + (count - 6) * 4;
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
    return { x: Math.cos(angle) * ring, y: Math.sin(angle) * ring };
  });
}

export function anchorForMarker(
  index: MarkerIndex,
  bbox: MapBBox,
  zoom: number,
  markerId: string,
  spreadClusterId: number | null,
): { longitude: number; latitude: number } | null {
  for (const feature of index.getClusters(bbox, Math.max(0, Math.floor(zoom)))) {
    const [longitude, latitude] = feature.geometry.coordinates;
    if (longitude == null || latitude == null) continue;
    if (!isClusterFeature(feature)) {
      if (feature.properties.markerId === markerId) return { longitude, latitude };
      continue;
    }
    if (feature.properties.cluster_id === spreadClusterId) continue;
    const leaves = index.getLeaves(feature.properties.cluster_id, Number.POSITIVE_INFINITY);
    if (leaves.some((leaf) => leaf.properties.markerId === markerId)) return { longitude, latitude };
  }
  return null;
}

function centroid(features: { geometry: { coordinates: number[] } }[]): [number, number] {
  const bounds = featureBounds(features);
  return [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
}

function featureBounds(features: { geometry: { coordinates: number[] } }[]): MapBBox {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const feature of features) {
    const [longitude, latitude] = feature.geometry.coordinates;
    west = Math.min(west, longitude ?? west);
    east = Math.max(east, longitude ?? east);
    south = Math.min(south, latitude ?? south);
    north = Math.max(north, latitude ?? north);
  }
  return [west, south, east, north];
}
