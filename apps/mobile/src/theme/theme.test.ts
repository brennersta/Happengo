import { contrastRatio } from "./contrast";
import { darkPalette, lightPalette, theme } from "./theme";

test("brand tokens use the Happengo orange and navy", () => {
  expect(theme.primary).toBe("#FF7628");
  expect(theme.navy).toBe("#14213D");
  expect(theme.brand).toBe(theme.primary);
  expect(theme.brandInk).toBe(theme.navy);
  expect(theme.gradient).toEqual([theme.primary, theme.primary]);
  expect(lightPalette.primary).toBe(theme.primary);
  expect(darkPalette.primary).toBe(theme.primary);
  expect(darkPalette.navy).toBe(theme.navy);
});

test("text, links, and button labels meet WCAG AA", () => {
  // Bright orange is a fill. It is below 4.5:1 and below 3:1 on white, so it is not used for text or for a lone icon on white.
  expect(contrastRatio(lightPalette.primary, "#FFFFFF")).toBeLessThan(3);
  expect(contrastRatio(lightPalette.primaryText, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.primaryText, lightPalette.page)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.primaryText, lightPalette.primarySubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.onPrimary, lightPalette.primary)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.onPrimary, lightPalette.primaryHover)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.onPrimary, lightPalette.primaryPressed)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.ink, lightPalette.surface)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.muted, lightPalette.page)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.chipText, lightPalette.surface)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.success, lightPalette.successSubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.warning, lightPalette.warningSubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.danger, lightPalette.dangerSubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.incidentText, lightPalette.incidentSubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.onIncident, lightPalette.incident)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(lightPalette.onNavy, lightPalette.navy)).toBeGreaterThanOrEqual(4.5);

  expect(contrastRatio(darkPalette.primaryText, darkPalette.page)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.primaryText, darkPalette.surface)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.primaryText, darkPalette.primarySubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.ink, darkPalette.surface)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.muted, darkPalette.page)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.success, darkPalette.successSubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.warning, darkPalette.warningSubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.danger, darkPalette.dangerSubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.incidentText, darkPalette.incidentSubtle)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(darkPalette.onPrimary, darkPalette.primary)).toBeGreaterThanOrEqual(4.5);
});

test.each([lightPalette, darkPalette])("keeps readable text on all surfaces ($scheme)", (palette) => {
  for (const background of [palette.page, palette.surface, palette.surfaceRaised, palette.surfaceMuted]) {
    expect(contrastRatio(palette.muted, background)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(palette.primaryText, background)).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrastRatio(palette.chipText, palette.chip)).toBeGreaterThanOrEqual(7);
  expect(contrastRatio(palette.disabledText, palette.disabledFill)).toBeGreaterThanOrEqual(7);
  expect(contrastRatio(palette.ink, palette.surface)).toBeGreaterThanOrEqual(12);
});
