import { createMapPressGate } from "./mapPressGate";

test.each([true, false])("ignores a map callback from the same tap when marker is first: %s", (markerFirst) => {
  jest.useFakeTimers();
  try {
    const gate = createMapPressGate();
    const dismiss = jest.fn();
    if (markerFirst) gate.marker();
    gate.map(dismiss);
    if (!markerFirst) gate.marker();
    jest.runOnlyPendingTimers();
    expect(dismiss).not.toHaveBeenCalled();
    gate.map(dismiss);
    jest.runOnlyPendingTimers();
    expect(dismiss).toHaveBeenCalledTimes(1);
    gate.dispose();
  } finally {
    jest.useRealTimers();
  }
});
