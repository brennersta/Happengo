import { useEffect, useState } from "react";

const exampleKeys = ["pickupFootball", "guitarCircle", "garageSale", "happyHour"] as const;
export const titleRotationInterval = 4_000;

export function useTitleExample(focused: boolean, reduceMotion: boolean, title: string) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (focused || reduceMotion || title) return;
    const timer = setInterval(() => setIndex((current) => (current + 1) % exampleKeys.length), titleRotationInterval);
    return () => clearInterval(timer);
  }, [focused, reduceMotion, title]);
  return exampleKeys[reduceMotion ? 0 : index];
}
