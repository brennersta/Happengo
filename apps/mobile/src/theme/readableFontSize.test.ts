import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Map pin and cluster sizes are eligible for an exemption. Tab labels must be at least 12.
const allowlist = new Map([
  ["navigation/FloatingTabBar.tsx:label", 12],
]);

test("readable text in screens and components is at least 14 px", () => {
  const src = join(__dirname, "..");
  const violations: string[] = [];
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".tsx")) continue;
    const lines = readFileSync(join(src, file), "utf8").split("\n");
    for (const [index, line] of lines.entries()) {
      const style = /^\s*(\w+):\s*\{/.exec(line)?.[1];
      const minimum = allowlist.get(`${file}:${style}`) ?? 14;
      for (const match of line.matchAll(/\bfontSize:\s*(\d+(?:\.\d+)?)/g)) {
        if (Number(match[1]) < minimum) violations.push(`${file}:${index + 1} (${match[0]})`);
      }
    }
  }
  expect(violations).toEqual([]);
});
