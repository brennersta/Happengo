import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fetchClient } from "@/api/client";
import { RequestVerification } from "./VerificationRequests";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/api/client", () => ({ fetchClient: { GET: jest.fn() } }));

test("the requester view never renders a proof URL from the API", async () => {
  const proofUrl = "https://example.org/private-proof";
  const request = { id: "request", status: "pending", type: "business", label: "Local Cafe",
    message: "Our public request message", proofUrl };
  jest.mocked(fetchClient.GET).mockResolvedValue({ data: request, response: { ok: true, status: 200 } } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let renderer: ReactTestRenderer | undefined;
  jest.useFakeTimers();
  try {
    await act(async () => {
      renderer = create(<QueryClientProvider client={client}>
        <RequestVerification userId="requester" suspended={false} />
      </QueryClientProvider>);
    });
    await act(async () => { await jest.runOnlyPendingTimersAsync(); });
    const output = JSON.stringify(renderer?.toJSON());
    expect(output).toContain(request.message);
    expect(output).not.toContain(proofUrl);
  } finally {
    await act(async () => renderer?.unmount());
    client.clear();
    jest.useRealTimers();
  }
});
