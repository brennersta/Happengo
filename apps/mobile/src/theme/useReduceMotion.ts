import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

export function useReduceMotion() {
  const [reduce, setReduce] = useState(() => {
    if (Platform.OS === "web" && typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });
  useEffect(() => {
    if (Platform.OS === "web" && typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      const onChange = () => setReduce(media.matches);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    }
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReduce(enabled); });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  return reduce;
}

