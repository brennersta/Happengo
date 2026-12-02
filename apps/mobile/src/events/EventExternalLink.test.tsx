import "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { EventExternalLink } from "./EventExternalLink";

test("shows the label and destination host for a valid link, and hides an absent or invalid link", async () => {
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => { renderer = create(<EventExternalLink externalUrl="https://tickets.example/doors" />); });
    const output = JSON.stringify(renderer.toJSON());
    expect(output).toContain("More information");
    expect(output).toContain("tickets.example");
    for (const value of [undefined, "javascript:alert(1)"]) {
      await act(async () => { renderer.update(<EventExternalLink externalUrl={value} />); });
      expect(renderer.toJSON()).toBeNull();
    }
  } finally {
    await act(async () => renderer?.unmount());
  }
});
