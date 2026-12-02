import i18n, { i18nReady } from "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { initials, ProfileAvatar, VerificationBadge } from "./ProfileIdentity";

test("initials use the first two names and tolerate missing names", () => {
  expect(initials("  Ágata da Silva ")).toBe("ÁD");
  expect(initials("Venue")).toBe("V");
  expect(initials(null)).toBe("");
});

test("profile photo falls back to initials and verification exposes its label", async () => {
  await i18nReady;
  await i18n.changeLanguage("en");
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<>
      <ProfileAvatar name="Ágata Silva" />
      <VerificationBadge verification={{ label: "Restaurant" }} />
    </>);
  });
  const labels = renderer.root.findAllByType(Text).map((text) => text.props.children);
  expect(labels).toContain("ÁS");
  expect(labels).toContain("Restaurant");
  expect(renderer.root.findAllByProps({ accessibilityLabel: "Verified: Restaurant" }).length).toBeGreaterThan(0);
  await act(async () => renderer.unmount());
});
