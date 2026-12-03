import type { TourPresentationStep } from "./tourSteps";

type Listener = () => void;

let active = false;
let step: TourPresentationStep | null = null;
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
  getStep: () => step,
  setStep(next: TourPresentationStep | null) {
    if (step === next) return;
    step = next;
    emit();
  },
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
