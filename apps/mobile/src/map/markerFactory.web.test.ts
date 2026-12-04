import { createWebMarker } from "./markerFactory.web";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { MapMarker } from "./types";

type FakeElement = {
  style: { cssText: string; boxShadow?: string };
  textContent?: string;
  type?: string;
  title?: string;
  setAttribute: jest.Mock;
  addEventListener: jest.Mock;
  append: jest.Mock;
  animate: jest.Mock;
};

function createElement(): FakeElement {
  return {
    style: { cssText: "" },
    setAttribute: jest.fn(),
    addEventListener: jest.fn(),
    append: jest.fn(),
    animate: jest.fn(),
  };
}

test("web marker leaves positioning to MapLibre and anchors at the pin tip", () => {
  const elements: FakeElement[] = [];
  const documentRef = {
    createElement: jest.fn(() => {
      const element = createElement();
      elements.push(element);
      return element;
    }),
  } as unknown as Pick<Document, "createElement">;
  const markerInstance = {
    setLngLat: jest.fn().mockReturnThis(),
    addTo: jest.fn().mockReturnThis(),
  };
  const Marker = jest.fn().mockImplementation(() => markerInstance);
  const maplibre = { Marker } as unknown as typeof import("maplibre-gl");
  const map = {} as MapLibreMap;
  const item: MapMarker = {
    id: "event-1",
    coordinate: { longitude: 24.75, latitude: 59.44 },
    title: "Open air concert",
    mainTag: "Music",
  };

  createWebMarker(maplibre, map, item, undefined, false, documentRef);

  const options = Marker.mock.calls[0]?.[0] as { element: FakeElement; anchor: string };
  expect(options.anchor).toBe("bottom");
  expect(options.element.style.cssText).not.toMatch(/(?:^|;)\s*(?:position|top|left|transform)\s*:/);
  expect(elements[1]?.style.cssText).toContain("position:relative");
  expect(elements[1]?.style.cssText).toContain("height:46px");
  expect(elements.some((element) => element.style.cssText.includes("background:#FFFFFF") && element.style.cssText.includes("border-radius:50%"))).toBe(true);
  expect(elements.every((element) => element.textContent == null || element.textContent === "")).toBe(true);
});

test.each([
  { elapsed: 0, reduced: false, pinAnimations: 1, ripples: 1 },
  { elapsed: 350, reduced: false, pinAnimations: 0, ripples: 1 },
  { elapsed: 900, reduced: false, pinAnimations: 0, ripples: 0 },
  { elapsed: 0, reduced: true, pinAnimations: 0, ripples: 0 },
])("welcome pin resumes its timeline at $elapsed ms (reduced motion: $reduced)", ({ elapsed, reduced, pinAnimations, ripples }) => {
  const elements: FakeElement[] = [];
  const documentRef = {
    createElement() {
      const element = createElement();
      elements.push(element);
      return element;
    },
  } as unknown as Pick<Document, "createElement">;
  const marker = { setLngLat: jest.fn().mockReturnThis(), addTo: jest.fn().mockReturnThis() };
  const maplibre = { Marker: jest.fn(() => marker) } as unknown as typeof import("maplibre-gl");
  createWebMarker(maplibre, {} as MapLibreMap, {
    id: "tour-example", title: "Open air concert", coordinate: { longitude: 24.75, latitude: 59.44 },
    tourMarker: true, tourEntranceAt: Date.now() - elapsed,
  }, undefined, reduced, documentRef);

  expect(elements[1]?.animate).toHaveBeenCalledTimes(pinAnimations);
  const aura = elements[2]?.animate;
  expect(aura).toHaveBeenCalledTimes(ripples);
  if (ripples) {
    expect(aura?.mock.calls[0]?.[1]).toEqual(expect.objectContaining({
      duration: 560, delay: expect.any(Number),
    }));
    expect(aura?.mock.calls[0]?.[1].delay).toBeLessThanOrEqual(240 - elapsed);
  }
});
