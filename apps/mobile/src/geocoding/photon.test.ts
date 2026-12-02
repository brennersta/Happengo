import { buildPhotonUrl, geocoderBaseUrl, moveHighlight, placeLabel, searchPlaces } from "./photon";

test("the public Photon host is the default and can be replaced", () => {
  expect(geocoderBaseUrl({})).toBe("https://photon.komoot.io");
  expect(geocoderBaseUrl({ EXPO_PUBLIC_GEOCODER_URL: "https://photon.example/api/" })).toBe("https://photon.example/api");
});

test("a short query never calls the geocoder", async () => {
  const fetchImpl = jest.fn();
  await expect(searchPlaces({ query: "sa", latitude: 59.4, longitude: 24.7, fetchImpl })).resolves.toEqual({ status: "idle", places: [] });
  expect(fetchImpl).not.toHaveBeenCalled();
});

test("the request is biased, limited, and carries no user identifier", async () => {
  const fetchImpl = jest.fn(async () => ({
    ok: true,
    json: async () => ({
      features: [
        { geometry: { coordinates: [-43.85, -16.07] }, properties: { name: "Santa Luzia", state: "Minas Gerais", country: "Brazil", osm_type: "R", osm_id: 1 } },
        { geometry: { coordinates: [-45.78, -4.27] }, properties: { name: "Santa Luzia", state: "Maranhão", country: "Brazil", osm_type: "R", osm_id: 2 } },
      ],
    }),
  }));
  const result = await searchPlaces({
    query: "santa",
    latitude: 59.437,
    longitude: 24.7536,
    locale: "en-US",
    fetchImpl,
    baseUrl: "https://photon.example",
  });
  const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  const parsed = new URL(url);
  expect(parsed.origin + parsed.pathname).toBe("https://photon.example/api/");
  expect(Object.fromEntries(parsed.searchParams.entries())).toEqual({
    q: "santa",
    limit: "7",
    lat: "59.437000",
    lon: "24.753600",
    lang: "en",
  });
  expect(init.credentials).toBe("omit");
  expect(init.headers).toEqual({ Accept: "application/json" });
  expect(result.places.map((place) => place.label)).toEqual([
    "Santa Luzia, Minas Gerais, Brazil",
    "Santa Luzia, Maranhão, Brazil",
  ]);
});

test.each(["pt-BR", "et", "et-EE"])("Photon requests omit unsupported locale %s", (locale) => {
  const url = buildPhotonUrl({ baseUrl: "https://photon.komoot.io", query: "rua", latitude: 1, longitude: 2, locale });
  expect(url.searchParams.has("lang")).toBe(false);
});

test("a failed response is an error and an abort is not swallowed", async () => {
  await expect(searchPlaces({
    query: "tallinn",
    latitude: 1,
    longitude: 2,
    fetchImpl: async () => ({ ok: false, json: async () => ({}) }),
  })).resolves.toEqual({ status: "error", places: [] });
  const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
  await expect(searchPlaces({
    query: "tallinn",
    latitude: 1,
    longitude: 2,
    fetchImpl: async () => { throw abort; },
  })).rejects.toBe(abort);
});

test("labels keep the region when names match, and keyboard highlight stops at the ends", () => {
  expect(placeLabel({ street: "Pikk", city: "Tallinn", country: "Estonia" })).toBe("Pikk, Tallinn, Estonia");
  expect(moveHighlight(0, "ArrowDown", 3)).toBe(1);
  expect(moveHighlight(2, "ArrowDown", 3)).toBe(2);
  expect(moveHighlight(0, "ArrowUp", 3)).toBe(0);
});

test.each([
  ["BR", "Rua Augusta", "Rua Augusta, 1500"],
  ["EE", "Narva mnt", "Narva mnt 1500"],
  ["US", "Main St", "1500 Main St"],
])("formats house numbers for %s", (countrycode, street, expected) => {
  expect(placeLabel({ countrycode, street, housenumber: "1500" })).toBe(expected);
});

test("keeps a named place and its full street address; postcode is opt-in", () => {
  const place = { name: "MASP", street: "Av. Paulista", housenumber: "1578", city: "São Paulo", postcode: "01310-200", countrycode: "BR" };
  expect(placeLabel(place)).toBe("MASP, Av. Paulista, 1578, São Paulo");
  expect(placeLabel(place, true)).toBe("MASP, Av. Paulista, 1578, São Paulo, 01310-200");
});

test("ranks the matching number first and preserves a typed number for a street-only pin", async () => {
  const features = [
    { type: "street", name: "Rua Augusta" },
    { type: "house", street: "Rua Augusta", housenumber: "1490" },
    { type: "house", street: "Rua Augusta", housenumber: "1500" },
  ].map((properties) => ({
    geometry: { coordinates: [-46.6, -23.5] }, properties: { ...properties, countrycode: "BR", postcode: "01305-100" },
  }));
  const search = (query: string) => searchPlaces({
    query, latitude: -23.5, longitude: -46.6,
    fetchImpl: async () => ({ ok: true, json: async () => ({ features }) }),
  });
  const result = await search("Rua Augusta 1500");
  expect(result.places.map(({ label }) => label)).toEqual(["Rua Augusta, 1500", "Rua Augusta, 1490", "Rua Augusta, 1500"]);
  expect(result.places[2]).toMatchObject({ approximate: true, longitude: -46.6, latitude: -23.5 });
  expect((await search("Rua Augusta 01305-100")).places[2]).toMatchObject({ label: "Rua Augusta" });
});
