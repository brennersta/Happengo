import { useEffect, useState } from "react";
import { Platform } from "react-native";

let keyboard = false;
const listeners = new Set<(value: boolean) => void>();

function setKeyboard(value: boolean) {
  if (keyboard === value) return;
  keyboard = value;
  listeners.forEach((listener) => listener(value));
}

if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("keydown", (event) => {
    if (event.key === "Tab" || event.key.startsWith("Arrow")) setKeyboard(true);
  });
  window.addEventListener("pointerdown", () => setKeyboard(false));
}

/** A focus ring for keyboard focus. Pointer focus does not draw one. */
export function useFocusVisible() {
  const [focused, setFocused] = useState(false);
  const [fromKeyboard, setFromKeyboard] = useState(keyboard);
  useEffect(() => {
    listeners.add(setFromKeyboard);
    return () => { listeners.delete(setFromKeyboard); };
  }, []);
  return {
    focusVisible: focused && (Platform.OS !== "web" || fromKeyboard),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };
}
