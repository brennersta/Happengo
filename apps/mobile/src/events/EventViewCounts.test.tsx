import i18n, { i18nReady } from "@/i18n";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { EventViewCounts } from "./EventViewCounts";

test.each([
  ["en", "Preview opens: 0", "Page views: 7"],
  ["pt-BR", "Aberturas da prévia: 0", "Visualizações da página: 7"],
])("shows the private counts when present in %s", async (locale, preview, page) => {
  await i18nReady;
  await i18n.changeLanguage(locale);
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(<EventViewCounts event={{ previewOpenCount: 0, pageViewCount: 7 }} />); });
  expect(renderer.root.findAllByType(Text).map((text) => text.props.children)).toEqual([preview, page]);
  await act(async () => renderer.update(<EventViewCounts event={{}} />));
  expect(renderer.toJSON()).toBeNull();
  await act(async () => renderer.unmount());
});
