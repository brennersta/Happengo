import { webSecurityHeaders } from "./web-security-headers.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const distIndex = resolve(dirname(fileURLToPath(import.meta.url)), "../dist/index.html");
const configured = process.env.EXPO_BASE_URL ?? "";
const base = (configured || (process.env.EXPO_PUBLIC_DEMO_MODE === "true" ? "/Happengo" : "")).replace(/\/$/, "");

const icons = `
<link rel="icon" href="${base}/favicon.ico" sizes="any">
<link rel="icon" href="${base}/favicon-32.png" type="image/png" sizes="32x32">
<link rel="icon" href="${base}/favicon-16.png" type="image/png" sizes="16x16">
<link rel="apple-touch-icon" href="${base}/apple-touch-icon.png" sizes="180x180">
<link rel="manifest" href="${base}/manifest.webmanifest">`;

let html = readFileSync(distIndex, "utf8");
if (!html.includes('rel="manifest"')) {
  html = html.replace("</head>", `${icons}\n</head>`);
}
if (!html.includes("<title>")) {
  html = html.replace("</head>", "<title>Happengo</title>\n</head>");
}
if (!html.includes('name="theme-color"')) {
  html = html.replace("</head>", '<meta name="theme-color" content="#14213D">\n</head>');
}
writeFileSync(distIndex, html);
console.log(`Web icons linked in dist/index.html (base ${base || "/"})`);

const securityHeaders = webSecurityHeaders(process.env);
writeFileSync(resolve(dirname(distIndex), "_headers"),
  ["/*", ...Object.entries(securityHeaders).map(([name, value]) => `  ${name}: ${value}`), ""].join("\n"));

// Pages advanced mode runs this entry point from the existing production export.
if (process.env.EXPO_PUBLIC_API_URL === "https://api.happengo.app" && process.env.EXPO_PUBLIC_DEMO_MODE !== "true") {
  const worker = resolve(dirname(fileURLToPath(import.meta.url)), "event-preview-worker.mjs");
  writeFileSync(resolve(dirname(distIndex), "_worker.js"), readFileSync(worker, "utf8")
    .replace(/^import .*?\n/, "")
    .replace("const securityHeaders = webSecurityHeaders();", () => `const securityHeaders = ${JSON.stringify(securityHeaders)};`));
  writeFileSync(resolve(dirname(distIndex), "_routes.json"), JSON.stringify({
    version: 1, include: ["/events/*"], exclude: [],
  }) + "\n");
}
