type Listener = () => void;

let active = false;
let replayNonce = 0;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** Lets Discover keep its controls on screen while the tour is open. */
export const tourSession = {
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  isActive: () => active,
  getReplayNonce: () => replayNonce,
  setActive(next: boolean) {
    if (active === next) return;
    active = next;
    emit();
  },
  requestReplay() {
    replayNonce += 1;
    emit();
  },
};
