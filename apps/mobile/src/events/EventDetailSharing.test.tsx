import "@/i18n";
import { Share } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import EventDetailScreen from "@/app/events/[id]";
import { fetchClient } from "@/api/client";

let mockRoute: { id: string; shareToken?: string };
jest.mock("expo-router", () => ({
  usePreventRemove: jest.fn(),
  useRouter: () => ({ back: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/events/example",
  useLocalSearchParams: () => mockRoute,
}));
jest.mock("@/auth/SignInButton", () => ({ SignInButton: () => null }));
jest.mock("@/mocks/config", () => ({ mocksEnabled: () => false }));
jest.mock("@/api/client", () => ({
  fetchClient: { GET: jest.fn(), PUT: jest.fn(), DELETE: jest.fn() },
}));

const event = {
  id: "example", title: "Test concert", tags: ["Music"], isOwner: false, approvalMode: "open",
  visibility: "unlisted", attendingCount: 0, interestedCount: 0, isInterested: false,
  startAt: "2099-12-01T10:00:00Z", endAt: "2099-12-01T12:00:00Z", address: "Tallinn", timeZoneId: "Europe/Tallinn",
};

const get = fetchClient.GET as unknown as jest.Mock<Promise<unknown>, [string]>;

let client: QueryClient;
let renderer: ReactTestRenderer;

async function renderDetail(owned: boolean, routeToken?: string) {
  mockRoute = { id: event.id, shareToken: routeToken };
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  client.setQueryData(["profile-session"], true);
  let marked = false;
  get.mockImplementation(async (path) => ({
    data: path.endsWith("/share-link") ? { shareToken: "owner-token" }
      : path.endsWith("/attendance/me") ? { status: null }
      : path.endsWith("/attendance/requests") ? { requests: [] }
      : path.endsWith("/comments") ? { items: [], nextCursor: null }
      : { ...event, isOwner: owned, isInterested: marked, interestedCount: Number(marked) },
    response: { ok: true, status: 200 },
  }) as never);
  jest.mocked(fetchClient.PUT).mockImplementation(async () => {
    marked = true;
    return { response: { ok: true } } as never;
  });
  jest.mocked(fetchClient.DELETE).mockImplementation(async () => {
    marked = false;
    return { response: { ok: true } } as never;
  });
  await act(async () => {
    renderer = create(<QueryClientProvider client={client}><EventDetailScreen /></QueryClientProvider>);
  });
  await flushQueries();
}

async function flushQueries() {
  await act(async () => { jest.advanceTimersByTime(0); });
  await act(async () => { jest.advanceTimersByTime(0); });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  client?.clear();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test.each([
  [true, undefined, "owner-token", 1],
  [false, "viewer-token", "viewer-token", 0],
])("shares the current unlisted URL when owner is %s", async (owned, routeToken, expected, reveals) => {
  await renderDetail(owned, routeToken);
  for (let tap = 0; tap < 2; tap += 1) {
    await act(async () => renderer.root.findAllByProps({ accessibilityLabel: "More event actions" })[0]?.props.onPress());
    await act(async () => renderer.root.findAllByProps({ accessibilityLabel: "Share" })[0]?.props.onPress());
  }
  expect(Share.share).toHaveBeenCalledTimes(2);
  expect(Share.share).toHaveBeenLastCalledWith(expect.objectContaining({
    url: `https://happengo.app/events/example?shareToken=${expected}`,
  }));
  expect(get.mock.calls.filter(([path]) => path.endsWith("/share-link"))).toHaveLength(reveals);
});

test("toggles interest with the route token and announces both results", async () => {
  await renderDetail(false, "viewer-token");
  const button = (label: string) => renderer.root.findAll((node) =>
    node.props.accessibilityLabel === label && typeof node.props.onPress === "function")[0]!;
  await act(async () => button("Interested").props.onPress());
  await flushQueries();
  const options = { params: { path: { eventId: event.id }, query: { shareToken: "viewer-token" } } };
  expect(fetchClient.PUT).toHaveBeenCalledWith("/v1/events/{eventId}/interest", options);
  expect(renderer.root.findAllByProps({ children: "Marked as interested" }).length).toBeGreaterThan(0);
  expect(button("Interested").props.accessibilityState.selected).toBe(true);
  expect(button("Interested").props.accessibilityHint).toBe("Remove interest");
  await act(async () => button("Interested").props.onPress());
  await flushQueries();
  expect(button("Interested").props.accessibilityState.selected).toBe(false);
  expect(fetchClient.DELETE).toHaveBeenCalledWith("/v1/events/{eventId}/interest", options);
  expect(renderer.root.findAllByProps({ children: "Interest removed" }).length).toBeGreaterThan(0);
});
