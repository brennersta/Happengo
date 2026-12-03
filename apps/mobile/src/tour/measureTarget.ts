import { discoverMapStore } from "@/map/discoverMapStore";
import { measureTourAnchor } from "./tourAnchors";
import { choosePinBox, type Box } from "./tourLayout";
import type { TourTarget } from "./tourSteps";

export function domBox(element: Element): Box {
  const rect = element.getBoundingClientRect();
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

export function readDomMarkers(doc: Document): { box: Box; cluster: boolean }[] {
  return [...doc.querySelectorAll(".maplibregl-marker")].map((element) => ({
    box: domBox(element),
    cluster: element.querySelector("[data-cluster]") != null,
  }));
}

export async function measureTourTarget(target: TourTarget): Promise<Box | null> {
  if (target === "pin") return measurePin();
  const anchored = await measureTourAnchor(target);
  if (anchored) return anchored;
  return boxFromTestId(target);
}

async function measurePin(): Promise<Box | null> {
  const map = (await measureTourAnchor("map")) ?? boxFromTestId("map");
  if (typeof document !== "undefined") {
    const highlighted = document.querySelector("[data-tour-highlight]");
    if (highlighted) return domBox(highlighted);
    const markers = readDomMarkers(document);
    if (markers.length > 0) return choosePinBox(markers, map);
  }
  const pin = discoverMapStore.getSnapshot().pinPoint;
  if (pin && map) {
    const size = 48;
    return { x: map.x + pin.x - size / 2, y: map.y + pin.y - size, width: size, height: size };
  }
  return choosePinBox([], map);
}

function boxFromTestId(id: string): Box | null {
  if (typeof document === "undefined") return null;
  const element = document.querySelector(`[data-testid="tour-${id}"]`);
  if (!(element instanceof HTMLElement)) return null;
  const box = domBox(element);
  if (box.width <= 0 && box.height <= 0) return null;
  return box;
}
