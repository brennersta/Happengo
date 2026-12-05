import { clusterColors, clusterGroup, clusterMaxZoom, clusterTarget, createMarkerIndex, isClusterFeature, spiderOffsets } from "./clusterMarkers";
import type { MapMarker } from "./types";

function marker(id: string, longitude: number, latitude: number, kind: "event" | "incident" = "event"): MapMarker {
  return { id, title: id, coordinate: { longitude, latitude }, kind };
}

const tallinn: [number, number, number, number] = [24.6, 59.3, 24.9, 59.5];

test("nearby markers cluster at city zoom and split when zoomed in", () => {
  const index = createMarkerIndex([
    marker("a", 24.75, 59.437),
    marker("b", 24.751, 59.438),
    marker("c", 24.9, 59.49),
  ]);
  const far = index.getClusters(tallinn, 8).filter(isClusterFeature);
  expect(far).toHaveLength(1);
  expect(far[0]?.properties.point_count).toBe(2);
  expect(far[0]?.properties.events).toBe(2);
  expect(far[0]?.properties.incidents).toBe(0);

  const close = index.getClusters(tallinn, 16).filter(isClusterFeature);
  expect(close).toHaveLength(0);
  const target = clusterTarget(index, far[0]!.properties.cluster_id, 8);
  expect(target.type).toBe("zoom");
  if (target.type === "zoom") expect(target.zoom).toBeGreaterThan(8);
});

test("a mixed cluster is navy and an incident cluster stays distinct", () => {
  expect(clusterGroup(3, 0)).toBe("events");
  expect(clusterGroup(0, 2)).toBe("incidents");
  expect(clusterGroup(1, 1)).toBe("mixed");
  expect(clusterColors("events").fill).toBe("#FF7628");
  expect(clusterColors("events").text).toBe("#14213D");
  expect(clusterColors("incidents").fill).toBe("#C2410C");
  expect(clusterColors("mixed").fill).toBe("#14213D");
  expect(clusterColors("mixed").text).toBe("#FFFFFF");

  const index = createMarkerIndex([
    marker("event", 24.75, 59.437, "event"),
    marker("fire", 24.751, 59.437, "incident"),
  ]);
  const [cluster] = index.getClusters(tallinn, 8).filter(isClusterFeature);
  expect(cluster?.properties.events).toBe(1);
  expect(cluster?.properties.incidents).toBe(1);
  expect(clusterGroup(cluster!.properties.events, cluster!.properties.incidents)).toBe("mixed");
});

test("co-located incidents can still open as a fan", () => {
  const index = createMarkerIndex([
    marker("choir", 24.7536, 59.437, "incident"),
    marker("quay", 24.7536, 59.437, "incident"),
  ]);
  const clusters = index.getClusters(tallinn, clusterMaxZoom).filter(isClusterFeature);
  expect(clusters).toHaveLength(1);
  const target = clusterTarget(index, clusters[0]!.properties.cluster_id, clusterMaxZoom);
  expect(target).toEqual({ type: "spread", markerIds: expect.arrayContaining(["choir", "quay"]) });
  const offsets = spiderOffsets(2);
  expect(offsets).toHaveLength(2);
  expect(offsets[0]).not.toEqual(offsets[1]);
  expect(spiderOffsets(8)).toHaveLength(8);
  expect(new Set(spiderOffsets(8).map((offset) => `${offset.x.toFixed(2)},${offset.y.toFixed(2)}`)).size).toBe(8);
});

test("a thousand markers collapse to far fewer clusters than pins", () => {
  const markers = Array.from({ length: 1000 }, (_, index) => marker(
    `m${index}`,
    24.7 + (index % 40) * 0.0008,
    59.4 + Math.floor(index / 40) * 0.0008,
    index % 17 === 0 ? "incident" : "event",
  ));
  const index = createMarkerIndex(markers);
  const visible = index.getClusters([24.7, 59.4, 24.74, 59.43], 11);
  expect(visible.length).toBeLessThan(80);
  expect(visible.length).toBeGreaterThan(0);
});


test("a same-place pin counts all its events inside a cluster and reappears when zoomed in", () => {
  const index = createMarkerIndex([
    { ...marker("place", 24.75, 59.437), placeCount: 2 },
    marker("nearby", 24.751, 59.437),
    marker("incident", 24.752, 59.437, "incident"),
  ]);
  const features = index.getClusters(tallinn, 10);
  expect(features).toHaveLength(1);
  expect(features[0]?.properties).toMatchObject({ cluster: true, point_count: 3, events: 3, incidents: 1 });
  expect(index.getClusters(tallinn, clusterMaxZoom).map((feature) => feature.properties)).toEqual(
    expect.arrayContaining([expect.objectContaining({ markerId: "place", eventCount: 2 })]),
  );
});

test("a same-place pin with no neighbors stays a single map point", () => {
  const index = createMarkerIndex([{ ...marker("place", 24.75, 59.437), placeCount: 2 }]);
  const features = index.getClusters(tallinn, 8);
  expect(features).toHaveLength(1);
  expect(features[0]?.properties).toMatchObject({ markerId: "place", eventCount: 2 });
});
