import assert from "node:assert/strict";
import test from "node:test";
import worker, { eventPreviewTags, isPreviewCrawler, previewCrawlerAgents } from "./event-preview-worker.mjs";
import { webSecurityHeaders } from "./web-security-headers.mjs";

const url = new URL("https://happengo.app/events/01000000-0000-4000-8000-000000000001");
const event = {
  title: 'Football "<today>"', startAt: "2026-12-03T16:00:00Z",
  timeZoneId: "Europe/Tallinn", visibility: "public", coverPhotoUrl: "https://cdn.example.com/photo.jpg?a=1&b=2",
};

test("public event previews contain escaped title, date and photo in crawler-readable HTML", async () => {
  const tags = await eventPreviewTags(url, async (target, options) => {
    assert.equal(new URL(target).origin, "https://api.happengo.app");
    assert.equal(options.headers, undefined);
    assert.equal(options.redirect, "manual");
    return Response.json(event);
  });
  assert.match(tags, /Football &quot;&lt;today&gt;&quot;/);
  assert.match(tags, /18:00/);
  assert.match(tags, /photo.jpg\?a=1&amp;b=2/);
});

test("preview metadata never includes private events, tokens, or missing events", async () => {
  for (const visibility of ["unlisted", "friends_only"]) {
    assert.equal(await eventPreviewTags(url, async () => Response.json({ ...event, visibility })), null);
  }
  assert.equal(await eventPreviewTags(url, async () => new Response(null, { status: 404 })), null);
  assert.equal(await eventPreviewTags(new URL(`${url}?shareToken=fixture`), () => assert.fail("Fetched a private link")), null);
});

test("matches crawler tokens without matching normal browsers or partial words", () => {
  for (const agent of previewCrawlerAgents) assert.equal(isPreviewCrawler(`Mozilla/5.0 (${agent}/2.0)`), true);
  for (const agent of ["", null, "Mozilla/5.0 Chrome/125 Safari/537.36", "NotWhatsApp", "SignalProcessing"]) {
    assert.equal(isPreviewCrawler(agent), false);
  }
});

test("normal shell preserves caching while crawlers cache only public metadata", async (t) => {
  const values = new Map();
  const writes = [];
  let calls = 0;
  let reply = () => Response.json(event);
  t.mock.method(globalThis, "fetch", (...args) => { calls++; return reply(...args); });
  const restore = (name, value) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  };
  restore("caches", { default: {
    match: (key) => values.get(key.url)?.clone(),
    put: async (key, response) => {
      assert.equal(response.headers.get("Cache-Control"), "public, max-age=300");
      values.set(key.url, response);
    },
  } });
  restore("HTMLRewriter", class {
    on(_, { element }) { element({ append: (tags) => { this.tags = tags; } }); return this; }
    transform(response) {
      const tags = this.tags;
      return new Response(new ReadableStream({
        async start(controller) {
          const body = await response.text();
          controller.enqueue(new TextEncoder().encode(body.replace("</head>", `${tags}</head>`)));
          controller.close();
        },
      }), response);
    }
  });
  const shell = "<head></head>";
  const env = { ASSETS: { fetch: async () => new Response(shell, { headers: {
    "Content-Type": "text/html", "Cache-Control": "public, max-age=900", ETag: '"shell"',
  } }) } };
  const load = (agent, target = url) => worker.fetch(new Request(target, {
    headers: { "User-Agent": agent, Authorization: "Bearer ignored", Cookie: "ignored=yes" },
  }), env, { waitUntil: (promise) => writes.push(promise) });
  const browser = await load("Mozilla/5.0 Chrome Safari");
  assert.equal(await browser.text(), shell);
  assert.equal(browser.headers.get("Cache-Control"), "public, max-age=900");
  assert.equal(browser.headers.get("ETag"), '"shell"');
  assert.match(browser.headers.get("Vary"), /User-Agent/i);
  const policy = browser.headers.get("Content-Security-Policy");
  assert.equal(policy, webSecurityHeaders()["Content-Security-Policy"]);
  assert.equal(browser.headers.get("Content-Security-Policy-Report-Only"), null);
  const directives = Object.fromEntries(policy.split("; ").map((directive) => {
    const [name, ...sources] = directive.split(" ");
    return [name, sources];
  }));
  assert.deepEqual(directives["frame-ancestors"], ["'none'"]);
  assert.ok(directives["connect-src"].includes("blob:"));
  assert.deepEqual(directives["child-src"], ["blob:"]);
  assert.deepEqual(directives["worker-src"], ["'self'", "blob:"]);
  assert.ok(directives["img-src"].includes("blob:") && directives["img-src"].includes("data:"));
  assert.ok(!directives["script-src"].includes("'unsafe-eval'"));
  assert.equal(calls, 0);

  const first = await load("WhatsApp");
  assert.equal(first.headers.get("Content-Security-Policy"), policy);
  assert.match(await first.text(), /Football &quot;&lt;today&gt;&quot;/);
  await Promise.all(writes);
  const cached = await load("TelegramBot", new URL(`${url}/?utm_source=chat`));
  assert.match(await cached.text(), /Football &quot;&lt;today&gt;&quot;/);
  assert.equal(calls, 1);
  assert.equal(await (await load("WhatsApp", new URL(`${url}?shareToken=private`))).text(), shell);
  assert.equal(calls, 1);

  values.clear();
  for (reply of [
    () => Response.json({ ...event, visibility: "unlisted" }),
    () => Response.json({ ...event, visibility: "friends_only" }),
    () => new Response(null, { status: 404 }),
    () => new Response("invalid json"),
    (_, { signal }) => new Promise((_, reject) => {
      const keepAlive = setTimeout(() => reject(new Error("Missing fetch timeout")), 2000);
      signal.addEventListener("abort", () => { clearTimeout(keepAlive); reject(signal.reason); });
    }),
  ]) {
    const fallback = await load("Applebot");
    assert.equal(await fallback.text(), shell);
    assert.equal(fallback.headers.get("Cache-Control"), "no-store");
    assert.equal(values.size, 0);
  }
  assert.equal(calls, 6);
});


test("the exported Pages rules and bundled worker enforce the same policy", async () => {
  const { execFileSync } = await import("node:child_process");
  const { cp, mkdir, mkdtemp, readFile, rm, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const root = await mkdtemp(join(tmpdir(), "happengo-csp-"));
  try {
    await mkdir(join(root, "dist"));
    await mkdir(join(root, "scripts"));
    await writeFile(join(root, "dist/index.html"), "<html><head></head><body></body></html>");
    for (const script of ["inject-web-icons.mjs", "event-preview-worker.mjs", "web-security-headers.mjs"]) {
      await cp(new URL(script, import.meta.url), join(root, "scripts", script));
    }
    execFileSync(process.execPath, [join(root, "scripts/inject-web-icons.mjs")], {
      env: { ...process.env, EXPO_PUBLIC_API_URL: "https://api.happengo.app", EXPO_PUBLIC_DEMO_MODE: "false" },
    });
    const rules = await readFile(join(root, "dist/_headers"), "utf8");
    const policy = rules.match(/^  Content-Security-Policy: (.+)$/m)?.[1];
    assert.ok(policy);
    assert.doesNotMatch(rules, /Content-Security-Policy-Report-Only:/i);
    const { default: exportedWorker } = await import(pathToFileURL(join(root, "dist/_worker.js")).href);
    const response = await exportedWorker.fetch(new Request(url), {
      ASSETS: { fetch: async () => new Response("<html></html>", { headers: { "Content-Type": "text/html" } }) },
    });
    assert.equal(response.headers.get("Content-Security-Policy"), policy);
    assert.equal(response.headers.get("Content-Security-Policy-Report-Only"), null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
