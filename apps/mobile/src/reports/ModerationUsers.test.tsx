import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TextInput } from "react-native";
import ModerationScreen from "@/app/moderation";
import { GradientButton } from "@/theme/ui";

const mockPush = jest.fn();
const mockGet = jest.fn<Promise<unknown>, [string, unknown?]>();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/moderation",
}));
jest.mock("@/api/client", () => ({ fetchClient: { GET: (...args: [string, unknown?]) => mockGet(...args) } }));

test.each([true, false])("user directory is moderator-only and supports search and profile navigation (%s)", async (isModerator) => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, gcTime: Infinity } } });
  client.setQueryData(["my-profile"], { id: "viewer", isModerator });
  mockGet.mockImplementation(async (path, options) => {
    if (path === "/v1/moderation/users") {
      const search = (options as { params: { query: { query: string } } }).params.query.query;
      return { data: { items: search ? [{
        userId: "host", displayName: "Tallinn Host", avatarUrl: null, verification: null,
        isSuspended: false, isModerator: false, createdAt: "2026-11-23T12:00:00Z", hostedEventCount: 2,
      }] : [], page: 1, totalCount: 1, pageSize: 50 } } as never;
    }
    return { data: path.endsWith("/queue") ? { items: [] } : path.endsWith("/suspended-users") ? [] : {} } as never;
  });
  let renderer!: ReactTestRenderer;
  jest.useFakeTimers();
  try {
    await act(async () => {
      renderer = create(<QueryClientProvider client={client}><ModerationScreen /></QueryClientProvider>);
    });
    const button = (label: string) => renderer.root.findAllByType(GradientButton).find((node) => node.props.label === label);
    if (!isModerator) {
      expect(button("Users")).toBeUndefined();
      expect(mockGet.mock.calls.some(([path]) => path === "/v1/moderation/users")).toBe(false);
      return;
    }
    await act(async () => { button("Users")?.props.onPress(); });
    const search = renderer.root.findAllByType(TextInput).find(({ props }) => props.accessibilityLabel === "Search users")!;
    await act(async () => { search.props.onChangeText("Tallinn"); });
    await act(async () => { button("Search users")?.props.onPress(); });
    await act(async () => { await jest.runOnlyPendingTimersAsync(); });
    expect(mockGet).toHaveBeenCalledWith("/v1/moderation/users", { params: { query: { query: "Tallinn", page: 1 } } });
    const link = renderer.root.findAllByProps({ accessibilityRole: "link" }).find(({ props }) => props.onPress);
    await act(async () => { link?.props.onPress(); });
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/users/[id]", params: { id: "host" } });
  } finally {
    await act(async () => renderer?.unmount());
    client.clear();
    jest.useRealTimers();
    jest.clearAllMocks();
  }
});
