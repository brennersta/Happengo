import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fetchClient } from "@/api/client";
import { useEventPhotoUploads } from "./useEventPhotoUploads";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("expo-router", () => ({ usePreventRemove: jest.fn() }));
jest.mock("@/api/client", () => ({ fetchClient: { POST: jest.fn() } }));
jest.mock("./coverPhoto", () => ({ pickEventPhotos: jest.fn() }));

const photo = (key: number) => ({ key, uri: `file:///photo-${key}.jpg`, bytes: new ArrayBuffer(4), state: "ready" as const });
const post = jest.mocked(fetchClient.POST);
const saved = { id: "gallery-event", isOwner: true, photos: [], visibility: "public" };
const success = { data: saved, response: { status: 201 } } as never;

let renderer: ReactTestRenderer;
let client: QueryClient;
let uploads: ReturnType<typeof useEventPhotoUploads>;

function TestGallery() {
  const current = useEventPhotoUploads();
  useEffect(() => { uploads = current; }, [current]);
  return null;
}

beforeEach(async () => {
  post.mockReset();
  client = new QueryClient();
  await act(async () => {
    renderer = create(<QueryClientProvider client={client}><TestGallery /></QueryClientProvider>);
  });
});

afterEach(async () => {
  await act(async () => renderer.unmount());
  client.clear();
  jest.useRealTimers();
});

test("uploads in order and does not start the next photo before the first finishes", async () => {
  let completeFirst!: (result: never) => void;
  post.mockReturnValueOnce(new Promise((resolve) => { completeFirst = resolve; })).mockResolvedValueOnce(success);
  let result!: Promise<number>;
  await act(async () => {
    result = uploads.upload("gallery-event", [photo(1), photo(2)]);
  });
  expect(post).toHaveBeenCalledTimes(1);
  expect(uploads.progress).toEqual({ current: 1, total: 2 });

  await act(async () => {
    completeFirst(success);
    expect(await result).toBe(0);
  });
  expect(post).toHaveBeenCalledTimes(2);
  expect(uploads.progress).toBeUndefined();
  expect(client.getQueryData(["event", "gallery-event"])).toEqual(saved);
});

test("cancelling waits for the current photo and skips the next one", async () => {
  let complete!: (result: never) => void;
  post.mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }));
  let result!: Promise<number>;
  await act(async () => {
    result = uploads.upload("gallery-event", [photo(1), photo(2)]);
  });
  await act(async () => {
    uploads.cancel();
    complete(success);
    expect(await result).toBe(1);
  });
  expect(post).toHaveBeenCalledTimes(1);
});

test.each([429, 503])("retries status %s once after Retry-After", async (status) => {
  jest.useFakeTimers();
  post.mockResolvedValueOnce({ response: { status, headers: { get: () => "2" } } } as never)
    .mockResolvedValueOnce(success);
  let result!: Promise<number>;
  await act(async () => {
    result = uploads.upload("gallery-event", [photo(1)]);
  });
  await act(async () => { await jest.advanceTimersByTimeAsync(1999); });
  expect(post).toHaveBeenCalledTimes(1);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1);
    expect(await result).toBe(0);
  });
  expect(post).toHaveBeenCalledTimes(2);
});
