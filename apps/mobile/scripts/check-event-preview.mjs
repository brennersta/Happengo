import assert from "node:assert/strict";
import test from "node:test";
import { eventPreviewTags } from "./event-preview-worker.mjs";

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
