import "@/i18n";
import { getDocumentAsync } from "expo-document-picker";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import EventImportsScreen from "@/app/event-imports";
import { fetchClient } from "@/api/client";

jest.mock("expo-router", () => ({ usePathname: () => "/event-imports" }));
jest.mock("@/navigation/MapPopup", () => ({ MapPopup: ({ children }: { children: React.ReactNode }) => children }));
jest.mock("@/auth/useSignedIn", () => ({ useSignedIn: () => ({ data: true }) }));
jest.mock("@/api/client", () => ({ fetchClient: { GET: jest.fn(), POST: jest.fn() } }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));

test("loads a JSON file for review without submitting it and preserves the draft if a replacement is invalid", async () => {
  const events = [{ title: "Tallinn concert" }];
  const raw = JSON.stringify(events);
  jest.mocked(fetchClient.GET).mockImplementation(async (path) => ({
    data: path === "/v1/me" ? { id: "admin", isImportAdmin: true } : [],
  }) as never);
  jest.mocked(fetchClient.POST).mockResolvedValue({ data: { created: [], skipped: [], invalid: [] } } as never);
  const selection = (text: string) => ({
    canceled: false as const,
    assets: [{ name: "events.json", uri: "file:///events.json", lastModified: 0, file: { text: async () => text } as File }],
  });
  jest.mocked(getDocumentAsync).mockResolvedValueOnce(selection(`\uFEFF${raw}`)).mockResolvedValueOnce(selection("{}"));
  jest.useFakeTimers();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  let renderer: ReactTestRenderer | undefined;
  try {
    await act(async () => {
      renderer = create(<QueryClientProvider client={client}><EventImportsScreen /></QueryClientProvider>);
    });
    await act(async () => { jest.advanceTimersByTime(0); });
    const button = (label: string) => renderer!.root.findByProps({ label });
    const choose = () => button("Choose JSON file").props.onPress();
    const draft = () => renderer!.root.findAllByProps({
      accessibilityLabel: "Paste an array of up to 100 events (JSON)",
    })[0]?.props.value;
    await act(async () => choose());
    expect(draft()).toBe(raw);
    expect(fetchClient.POST).not.toHaveBeenCalled();
    await act(async () => choose());
    expect(draft()).toBe(raw);
    await act(async () => button("Import for review").props.onPress());
    expect(fetchClient.POST).toHaveBeenCalledWith("/v1/admin/imports", { body: events });
  } finally {
    await act(async () => renderer?.unmount());
    client.clear();
    jest.useRealTimers();
  }
});
