import { useEffect, useState } from "react";
import type { EventTag } from "@/map/markerStyle";

export const titleSuggestions = {
  pickupFootball: "Sports", guitarCircle: "Music", garageSale: "Family", happyHour: "Nightlife",
} as const satisfies Record<string, EventTag>;

export const suggestionKeys = Object.keys(titleSuggestions) as (keyof typeof titleSuggestions)[];
export const titleRotationInterval = 4_000;
export const showTitleSuggestions = (editing: boolean, title: string) => !editing && title.length === 0;

export function addSuggestionTag(tags: EventTag[], key: keyof typeof titleSuggestions) {
  const tag = titleSuggestions[key];
  return tags.includes(tag) ? tags : [...tags, tag];
}

export function useTitleExample(focused: boolean, reduceMotion: boolean, title: string) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (focused || reduceMotion || title) return;
    const timer = setInterval(() => setIndex((current) => (current + 1) % suggestionKeys.length), titleRotationInterval);
    return () => clearInterval(timer);
  }, [focused, reduceMotion, title]);
  return suggestionKeys[reduceMotion ? 0 : index];
}
