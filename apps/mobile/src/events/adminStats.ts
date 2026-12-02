export const durationLabels: Readonly<Record<string, string>> = {
  le15: "≤15m", le30: "≤30m", le60: "≤1h", le120: "≤2h", le240: "≤4h", le360: "≤6h", gt360: ">6h",
};

export function relativeBar(value: number, max: number): `${number}%` {
  return `${max > 0 ? Math.max(0, Math.min(100, 100 * value / max)) : 0}%`;
}
