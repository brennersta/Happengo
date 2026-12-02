import { anonymousViewerKey, createViewerKeyReader, viewerKeyStore } from "./eventViewKey";

jest.mock("expo-crypto", () => ({ randomUUID: jest.fn() }));

const sample = "28a5699d-dd7a-4b80-8c96-4f4cadbd3b05";

test("concurrent requests share one generated key and persist it for a new app session", async () => {
  let saved: string | null = null;
  const store = { getItem: jest.fn(() => saved), setItem: jest.fn((_key: string, value: string) => { saved = value; }) };
  const make = jest.fn(() => sample);
  const read = createViewerKeyReader(() => store, make);
  await expect(Promise.all([read(), read()])).resolves.toEqual([sample, sample]);
  expect(make).toHaveBeenCalledTimes(1);
  expect(store.setItem).toHaveBeenCalledWith(anonymousViewerKey, sample);
  await expect(createViewerKeyReader(() => store, make)()).resolves.toBe(sample);
  expect(make).toHaveBeenCalledTimes(1);
});

test("web uses local storage and native uses the async store", () => {
  const local = { getItem: jest.fn(), setItem: jest.fn() };
  const native = { getItem: jest.fn(), setItem: jest.fn() };
  const browser = jest.fn(() => local);
  expect(viewerKeyStore("ios", browser, native)).toBe(native);
  expect(viewerKeyStore("android", browser, native)).toBe(native);
  expect(browser).not.toHaveBeenCalled();
  expect(viewerKeyStore("web", browser, native)).toBe(local);
});
