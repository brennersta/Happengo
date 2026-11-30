import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { mocksEnabled } from "@/mocks/config";
import { auth } from "./auth0";
import { CreateSignInGate } from "./CreateSignInGate";
import { SignInButton } from "./SignInButton";

jest.mock("expo-router", () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock("@/mocks/config", () => ({ mocksEnabled: jest.fn() }));
jest.mock("./auth0", () => ({ auth: { getAccessToken: jest.fn() } }));
jest.mock("./SignInButton", () => ({ SignInButton: () => null }));

const getAccessToken = jest.mocked(auth.getAccessToken);
let renderer: ReactTestRenderer;

beforeEach(() => {
  getAccessToken.mockReset().mockResolvedValue(null);
  jest.mocked(mocksEnabled).mockReturnValue(false);
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
});

async function renderGate(message: string) {
  await act(async () => {
    renderer = create(<CreateSignInGate message={message}><Text testID="create-form">Form</Text></CreateSignInGate>);
  });
}

test.each(["Sign in to create events", "Sign in to report an incident."])(
  "shows the sign-in action before the form and reveals it after sign-in (%s)",
  async (message) => {
    await renderGate(message);
    expect(renderer.root.findByProps({ accessibilityRole: "header" }).props.children).toBe(message);
    expect(renderer.root.findByProps({ accessibilityLabel: "Happengo" })).toBeTruthy();
    expect(renderer.root.findAllByProps({ testID: "create-form" })).toHaveLength(0);
    await act(async () => renderer.root.findByType(SignInButton).props.onSignedIn());
    expect(renderer.root.findAllByProps({ testID: "create-form" }).length).toBeGreaterThan(0);
  },
);

test("opens a form immediately in demo mode without checking the token", async () => {
  jest.mocked(mocksEnabled).mockReturnValue(true);
  await renderGate("Sign in");
  expect(renderer.root.findAllByProps({ testID: "create-form" }).length).toBeGreaterThan(0);
  expect(getAccessToken).not.toHaveBeenCalled();
});

test("opens the form when a token is already available", async () => {
  getAccessToken.mockResolvedValue("access-token");
  await renderGate("Sign in");
  expect(renderer.root.findAllByProps({ testID: "create-form" }).length).toBeGreaterThan(0);
  expect(renderer.root.findAllByType(SignInButton)).toHaveLength(0);
});
