import { linkIcon } from "./linkIcon";

test.each([
  ["www.instagram.com", "logo-instagram"],
  ["x.com", "logo-twitter"],
  ["m.tiktok.com", "logo-tiktok"],
  ["www.facebook.com", "logo-facebook"],
  ["youtu.be", "logo-youtube"],
  ["instagram.com.example.org", "open-outline"],
])("uses the expected icon for %s", (host, icon) => {
  expect(linkIcon(host)).toBe(icon);
});
