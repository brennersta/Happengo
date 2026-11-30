import { useEffect, useRef, type ComponentRef, type RefObject } from "react";
import { View } from "react-native";
import type { Box } from "./tourLayout";

type Measurable = {
  measureInWindow?: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void | Promise<Box | null | undefined>;
};

export function useAnchorRef() {
  return useRef<ComponentRef<typeof View>>(null);
}

type Measurer = () => Promise<Box | null>;

const anchors = new Map<string, Measurer>();

export function registerTourAnchor(id: string, measure: Measurer): () => void {
  anchors.set(id, measure);
  return () => {
    if (anchors.get(id) === measure) anchors.delete(id);
  };
}

export function measureTourAnchor(id: string): Promise<Box | null> {
  const measure = anchors.get(id);
  if (!measure) return Promise.resolve(null);
  return measure().catch(() => null);
}

export function measureNode(node: Measurable | null): Promise<Box | null> {
  const measure = node?.measureInWindow;
  if (!node || typeof measure !== "function") return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (box: Box | null | undefined) => {
      if (settled) return;
      settled = true;
      if (!box || (box.width <= 0 && box.height <= 0)) resolve(null);
      else resolve(box);
    };
    try {
      const result = measure.call(node, (x, y, width, height) => finish({ x, y, width, height }));
      if (result && typeof (result as Promise<Box | null | undefined>).then === "function") {
        void (result as Promise<Box | null | undefined>).then(finish).catch(() => finish(null));
      }
    } catch {
      finish(null);
    }
  });
}

export function useTourAnchor(id: string | null | undefined, ref: RefObject<ComponentRef<typeof View> | null>) {
  useEffect(() => {
    if (!id) return;
    return registerTourAnchor(id, () => measureNode(ref.current));
  }, [id, ref]);
}
