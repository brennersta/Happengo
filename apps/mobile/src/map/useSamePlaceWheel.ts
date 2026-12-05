import { useEffect, useEffectEvent, useRef, type ComponentRef, type RefObject } from "react";
import { Platform, View } from "react-native";

export function useSamePlaceWheel(
  ref: RefObject<ComponentRef<typeof View> | null>,
  enabled: boolean,
  onPage: (direction: number) => void,
  pageKey?: string,
) {
  const gesture = useRef({ lastAt: 0, distance: 0, paged: false, direction: 0 });
  const wheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    event.stopPropagation();
    const state = gesture.current;
    const direction = Math.sign(event.deltaX);
    if (event.timeStamp - state.lastAt > 180 || state.direction !== direction) {
      state.distance = 0;
      state.paged = false;
    }
    state.lastAt = event.timeStamp;
    state.direction = direction;
    if (state.paged) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 40 : 1;
    state.distance += event.deltaX * unit;
    if (Math.abs(state.distance) >= 24) {
      state.paged = true;
      onPage(direction);
    }
  });

  useEffect(() => {
    if (Platform.OS !== "web" || !enabled) return;
    const node = ref.current as unknown as HTMLElement | null;
    const listener = (event: WheelEvent) => wheel(event);
    node?.addEventListener("wheel", listener, { passive: false });
    return () => node?.removeEventListener("wheel", listener);
  }, [enabled, pageKey, ref]);
}
