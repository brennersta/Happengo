import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import IncidentDetailScreen from "@/app/incidents/[id]";
import { SignInButton } from "@/auth/SignInButton";
import { fetchClient } from "@/api/client";

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/incidents/example",
  useLocalSearchParams: () => ({ id: "example" }),
}));
jest.mock("@/auth/SignInButton", () => ({ SignInButton: () => null }));
jest.mock("@/mocks/config", () => ({ mocksEnabled: () => false }));
jest.mock("@/api/client", () => ({ fetchClient: { GET: jest.fn() } }));

test("an active incident offers one sign-in for voting or reporting", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  const incident = {
    id: "example", category: "other", isActive: true, isReporter: false,
    description: "Test incident", address: "Tallinn", stillThereCount: 0, goneCount: 0,
    createdAt: "2026-12-01T10:00:00Z", lastConfirmedAt: "2026-12-01T10:00:00Z",
  };
  jest.mocked(fetchClient.GET).mockResolvedValue({ data: incident } as never);
  client.setQueryData(["incident", "example"], incident);
  client.setQueryData(["profile-session"], false);
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => {
      renderer = create(<QueryClientProvider client={client}><IncidentDetailScreen /></QueryClientProvider>);
    });
    expect(renderer.root.findAllByType(SignInButton)).toHaveLength(1);
    expect(renderer.root.findAllByProps({ children: "Sign in to vote or report this incident." }).length).toBeGreaterThan(0);
  } finally {
    await act(async () => renderer?.unmount());
    client.clear();
  }
});
