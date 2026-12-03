import { exampleEvent, tourEventSet, tourPresentation } from "./tourDemo";
import { tourStepIds } from "./tourSteps";

test.each(tourStepIds)("skipping %s drops the entire temporary presentation", (step) => {
  expect(tourPresentation(step)).not.toBeNull();
  expect(tourPresentation(null)).toBeNull();
});

test("uses the example even when real events are in view", () => {
  const center = { latitude: 59.4, longitude: 24.7 };
  const now = Date.parse("2026-12-01T10:00:00Z");
  const example = exampleEvent(center, now, "Happy hour with friends!", "City center");
  const real = [{ ...example, id: "real-event", title: "Real concert" }];
  const tour = tourEventSet(example);
  expect(tour).toEqual({ nearest: example, events: [example], isExample: true });
  expect(tour.events).not.toContain(real[0]);
  expect(example).toMatchObject({ ...center, id: "tour-example", startAt: "2026-12-01T11:00:00.000Z" });
  expect(tourPresentation(null)).toBeNull();
});
