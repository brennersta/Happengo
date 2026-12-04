import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { webSecurityHeaders } from "./web-security-headers.mjs";

const require = createRequire(import.meta.url);
const exec = promisify(execFile);
const mapWorker = require.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs");
const types = {
  ".css": "text/css",
  ".html": "text/html",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export async function serveE2eExport(appRoot, port, demo) {
  const output = await mkdtemp(join(tmpdir(), "happengo-discover-"));
  const env = {
    ...process.env,
    CI: "1",
    NODE_ENV: "production",
    EXPO_NO_TELEMETRY: "1",
    EXPO_BASE_URL: "",
    EXPO_PUBLIC_API_URL: "http://localhost:5080",
    EXPO_PUBLIC_DEMO_MODE: String(demo),
    EXPO_PUBLIC_API_MOCK: "false",
  };
  const headers = webSecurityHeaders(env);
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      const asset = resolve(output, `.${pathname}`);
      if (asset !== output && !asset.startsWith(output + sep)) {
        response.writeHead(404, headers).end();
        return;
      }
      const file = ["/maplibre/maplibre-gl-worker.mjs", "/Happengo/maplibre/maplibre-gl-worker.mjs"].includes(pathname)
        ? mapWorker
        : extname(asset) ? asset : join(output, "index.html");
      const body = await readFile(file);
      response.writeHead(200, {
        ...headers,
        "Content-Type": types[extname(file)] ?? "application/octet-stream",
      }).end(body);
    } catch {
      response.writeHead(404, headers).end();
    }
  });
  const close = async () => {
    if (server.listening) await new Promise((done) => server.close(done));
    await rm(output, { recursive: true, force: true });
  };
  try {
    await exec(process.execPath, [require.resolve("expo/bin/cli"), "export", "--platform", "web", "--output-dir", output], {
      cwd: appRoot, env, timeout: 120_000,
    });
    await new Promise((done, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", done);
    });
    return { close };
  } catch (error) {
    await close();
    throw error;
  }
}
