import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { auth } from "@/auth";
import { MapPopup } from "@/navigation/MapPopup";
import ProfileScreen from "@/app/(tabs)/profile";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), navigate: jest.fn(), canGoBack: () => false }),
  useLocalSearchParams: () => ({}),
  usePathname: () => "/profile",
}));
jest.mock("@/auth/SignInButton", () => ({ SignInButton: () => null }));

let renderer: ReactTestRenderer;
let client: QueryClient;

beforeEach(() => {
  jest.spyOn(auth, "getAccessToken").mockResolvedValue(null);
});

afterEach(async () => {
  jest.restoreAllMocks();
  await act(async () => renderer?.unmount());
  client?.clear();
});

test("signed-out profile opens as a popup over the map", async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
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
  expect(renderer.root.findByType(MapPopup).props.dialog).toBe("detail");
  expect(renderer.root.findByProps({ accessibilityRole: "header" }).props.children).toBe("Profile");
  expect(renderer.root.findAll((node) => node.props?.children === "Sign in to create and manage your events.").length).toBeGreaterThan(0);
  const languageButton = renderer.root.findAllByProps({ accessibilityLabel: "Language: English" })[0];
  if (!languageButton) throw new Error("Missing profile language button");
  expect(languageButton.props.accessibilityState.expanded).toBe(false);
  expect(renderer.root.findAllByProps({ accessibilityRole: "radio" })).toHaveLength(0);
  await act(async () => languageButton.props.onPress());
  expect(languageButton.props.accessibilityState.expanded).toBe(true);
  for (const language of ["English", "Português (Brasil)", "Eesti", "Русский"]) {
    expect(renderer.root.findAllByProps({ accessibilityRole: "radio" })
      .some((option) => option.findAll((node) => node.props.children === language).length > 0)).toBe(true);
  }
  await act(async () => languageButton.props.onPress());
  expect(renderer.root.findAllByProps({ accessibilityRole: "radio" })).toHaveLength(0);
  expect(renderer.root.findAllByProps({ accessibilityLabel: "Close" }).length).toBeGreaterThan(0);
});
