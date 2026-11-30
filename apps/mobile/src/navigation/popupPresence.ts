const listeners = new Set<() => void>();
let openPopups = 0;

function notify() {
  listeners.forEach((listener) => listener());
}

/** True while any map popup is mounted, including the Discover list. */
export const popupPresence = {
  getSnapshot: () => openPopups > 0,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  mount() {
    openPopups += 1;
    notify();
    return () => {
      openPopups = Math.max(0, openPopups - 1);
      notify();
    };
  },
};
