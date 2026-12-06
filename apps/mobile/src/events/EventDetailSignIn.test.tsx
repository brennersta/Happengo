import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import EventDetailScreen from "@/app/events/[id]";
import { SignInButton } from "@/auth/SignInButton";
import { fetchClient } from "@/api/client";
import { GradientButton } from "@/theme/ui";

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  usePreventRemove: jest.fn(),
  useRouter: () => ({ push: mockNavigate, replace: mockNavigate, back: mockNavigate }),
  usePathname: () => "/events/example",
  useLocalSearchParams: () => ({ id: "example" }),
}));
jest.mock("@/mocks/config", () => ({ mocksEnabled: () => false }));
jest.mock("@/auth/SignInButton", () => ({ SignInButton: () => null }));
jest.mock("@/api/client", () => ({ fetchClient: { GET: jest.fn() } }));

test.each([[false, "Join event"], [true, "I plan to go"]])(
  "signs in and reveals participation without navigation (imported: %s)", async (imported, joinLabel) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  const event = {
    id: "example", imported, title: "Test concert", tags: ["Music"], isOwner: false, approvalMode: "open",
    startAt: "2026-12-01T10:00:00Z", endAt: "2026-12-01T12:00:00Z",
    address: "Tallinn", timeZoneId: "Europe/Tallinn", attendingCount: 0,
  };
  jest.mocked(fetchClient.GET).mockImplementation(async (path: string) => ({
    response: { status: 200 },
    data: path.endsWith("/comments") ? { items: [], nextCursor: null }
      : path.endsWith("/me") ? { status: "none" } : event,
  }) as never);
  client.setQueryData(["profile-session"], false);
  client.setQueryData(["event", "example"], event);
  let renderer!: ReactTestRenderer;
  jest.useFakeTimers();
  jest.setSystemTime(new Date("2026-12-01T09:00:00Z"));
  try {
    await act(async () => {
      renderer = create(<QueryClientProvider client={client}><EventDetailScreen /></QueryClientProvider>);
    });
    expect(renderer.root.findAllByType(SignInButton)).toHaveLength(1);
    expect(renderer.root.findAllByType(GradientButton).some((button) => button.props.label === joinLabel)).toBe(false);
    await act(async () => {
      renderer.root.findByType(SignInButton).props.onSignedIn();
      jest.advanceTimersByTime(0);
    });
    expect(renderer.root.findAllByType(SignInButton)).toHaveLength(0);
    expect(renderer.root.findAllByType(GradientButton).some((button) => button.props.label === joinLabel)).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  } finally {
    await act(async () => renderer?.unmount());
    client.clear();
    jest.useRealTimers();
  }
});
