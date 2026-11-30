import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { auth } from "@/auth";
import ProfileScreen from "@/app/(tabs)/profile";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), navigate: jest.fn(), canGoBack: () => false }),
  usePathname: () => "/profile",
}));
jest.mock("@/auth/SignInButton", () => ({ SignInButton: () => null }));

let renderer: ReactTestRenderer;

beforeEach(() => {
  jest.spyOn(auth, "getAccessToken").mockResolvedValue(null);
});

afterEach(async () => {
  jest.restoreAllMocks();
  await act(async () => renderer?.unmount());
});

test("signed-out profile opens as a popup over the map", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    renderer = create(
      <QueryClientProvider client={client}>
        <ProfileScreen />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
  expect(renderer.root.findByProps({ accessibilityRole: "header" }).props.children).toBe("Profile");
  expect(renderer.root.findAll((node) => node.props?.children === "Sign in to create and manage your events.").length).toBeGreaterThan(0);
  expect(renderer.root.findAllByProps({ accessibilityRole: "radio" }).length).toBeGreaterThan(0);
  expect(renderer.root.findAllByProps({ accessibilityLabel: "Close" }).length).toBeGreaterThan(0);
});
