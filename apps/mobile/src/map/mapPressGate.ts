/** Native can deliver map and marker callbacks for the same tap in either order. */
export function createMapPressGate() {
  let pending: ReturnType<typeof setTimeout> | undefined;
  let markerPressed = false;
  return {
    map(press: () => void) {
      if (markerPressed) return;
      clearTimeout(pending);
      pending = setTimeout(press, 0);
    },
    marker() {
      markerPressed = true;
      clearTimeout(pending);
      pending = setTimeout(() => { markerPressed = false; }, 0);
    },
    dispose() {
      clearTimeout(pending);
      markerPressed = false;
    },
  };
}
