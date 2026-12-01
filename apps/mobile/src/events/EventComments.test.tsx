import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { TextInput } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fetchClient } from "@/api/client";
import { GradientButton } from "@/theme/ui";
import { EventComments } from "./EventComments";

jest.mock("@/api/client", () => ({ fetchClient: { GET: jest.fn(), PUT: jest.fn(), POST: jest.fn() } }));

test("prompts for a comment name, then saves it before posting the first comment", async () => {
  const calls: string[] = [];
  const profile = { id: "viewer", displayName: null, shareAttendanceWithFriends: true, isModerator: false };
  jest.mocked(fetchClient.GET).mockImplementation(async (path) => ({
    data: path === "/v1/me" ? profile : { items: [], nextCursor: null },
  }) as never);
  jest.mocked(fetchClient.PUT).mockImplementation(async () => {
    calls.push("name");
    return { data: { ...profile, displayName: "Ana Sá" } } as never;
  });
  jest.mocked(fetchClient.POST).mockImplementation(async () => {
    calls.push("post");
    return { data: {
      id: "comment", authorDisplayName: "Ana Sá", body: "See you there!", createdAt: "2026-12-01T10:00:00Z",
    } } as never;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  client.setQueryData(["my-profile"], profile);
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => {
      renderer = create(<QueryClientProvider client={client}>
        <EventComments eventId="example" signedIn participating cancelled={false} />
      </QueryClientProvider>);
    });
    const input = (label: string) => renderer.root.findAllByType(TextInput)
      .find((node) => node.props.accessibilityLabel === label)!;
    const publish = renderer.root.findByType(GradientButton);
    expect(publish.props.disabled).toBe(false);
    await act(async () => publish.props.onPress());
    expect(fetchClient.POST).not.toHaveBeenCalled();
    await act(async () => {
      input("Your name on comments").props.onChangeText(" Ana Sá ");
      input("Write a comment").props.onChangeText("See you there!");
    });
    await act(async () => publish.props.onPress());
    expect(calls).toEqual(["name", "post"]);
    expect(fetchClient.PUT).toHaveBeenCalledWith("/v1/me/display-name", { body: { displayName: "Ana Sá" } });
    expect(fetchClient.POST).toHaveBeenCalledWith("/v1/events/{eventId}/comments", expect.objectContaining({
      body: { body: "See you there!" },
    }));
  } finally {
    await act(async () => renderer?.unmount());
    client.clear();
  }
});
