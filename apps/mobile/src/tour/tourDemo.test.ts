import { exampleEvent, tourEventSet, tourPresentation } from "./tourDemo";
import { tourStepIds } from "./tourSteps";

test.each(tourStepIds)("skipping %s drops the entire temporary presentation", (step) => {
  expect(tourPresentation(step)).not.toBeNull();
  expect(tourPresentation(null)).toBeNull();
});

test("only uses the example when the view has no real event", () => {
  const center = { latitude: 59.4, longitude: 24.7 };
  const now = Date.parse("2026-12-01T10:00:00Z");
  const example = exampleEvent(center, now, "Example · Live music café", "Example");
  const empty: typeof example[] = [];
  expect(tourEventSet(empty, example)).toEqual({ nearest: example, events: [example], isExample: true });
  expect(empty).toEqual([]);
  const real = [{ ...example, id: "far", latitude: 60 }, { ...example, id: "near" }];
  expect(tourEventSet(real, example)).toMatchObject({ nearest: { id: "near" }, events: real, isExample: false });
  expect(example).toMatchObject({ ...center, id: "tour-example", startAt: "2026-12-01T11:00:00.000Z" });
  expect(tourPresentation("pins")?.focusPin).toBe(true);
  expect(tourPresentation(null)).toBeNull();
});
