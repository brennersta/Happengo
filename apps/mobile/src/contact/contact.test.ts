import { CONTACT_EMAIL, contactMailto } from "./contact";

test("uses the Happengo inbox and encodes the optional subject", () => {
  expect(CONTACT_EMAIL).toBe("contato@happengo.app");
  expect(contactMailto()).toBe("mailto:contato@happengo.app");
  expect(contactMailto("Parcerias & apoio")).toBe("mailto:contato@happengo.app?subject=Parcerias%20%26%20apoio");
});
