import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fetchClient } from "@/api/client";
import { ReportAction } from "./ReportAction";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@/auth/InlineSignIn", () => ({ InlineSignIn: () => null }));
jest.mock("@/api/client", () => ({ fetchClient: { POST: jest.fn() } }));

const post = jest.mocked(fetchClient.POST);
let renderer: ReactTestRenderer;
let client: QueryClient;

beforeEach(() => {
  jest.useFakeTimers();
  post.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } });
});

afterEach(async () => {
  await act(async () => renderer.unmount());
  client.clear();
  jest.useRealTimers();
});

async function render(props: ComponentProps<typeof ReportAction>) {
  await act(async () => { renderer = create(
    <QueryClientProvider client={client}><ReportAction {...props} /></QueryClientProvider>,
  ); });
}

const reportButtons = () => renderer.root.findAll((node) =>
  node.props.accessibilityRole === "button" && typeof node.props.onPress === "function");

test.each(["event", "incident", "comment", "photo", "user"] as const)("reports %s once and displays a receipt", async (targetType) => {
  post.mockResolvedValue({ data: { targetType }, response: { status: 201 } } as never);
  const props = { targetType, targetId: "target", signedIn: true, shareToken: "test-share", contextEventId: "event" };
  await render(props);
  await act(async () => reportButtons()[0]!.props.onPress());
  await act(async () => {
    reportButtons()[1]!.props.onPress();
    await jest.runOnlyPendingTimersAsync();
  });
  expect(post).toHaveBeenCalledWith("/v1/reports", { body: {
    targetType, targetId: "target", reason: "inappropriate_content", shareToken: "test-share", contextEventId: "event",
  } });
  expect(reportButtons()).toHaveLength(0);
  expect(renderer.root.findAllByProps({ accessibilityRole: "text" }).some((node) => node.props.children === "reports.submitted")).toBe(true);
});

test.each([{ signedIn: false, isOwn: false }, { signedIn: true, isOwn: true }])(
  "hides inline reporting for signed-out or own content", async ({ signedIn, isOwn }) => {
    await render({ targetType: "photo", targetId: "photo", signedIn, isOwn, variant: "link" });
    expect(reportButtons()).toHaveLength(0);
  },
);
