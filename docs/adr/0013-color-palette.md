# 0013. Color palette

- Status: Accepted
- Date: 2026-11-30

## Context

The Happengo mark is coral `#FF6B4A` on navy `#14213D`. The app still painted most chrome with the old indigo and with one-off hex values. Bright coral also fails WCAG AA as text or as a lone icon on white: its contrast against `#FFFFFF` is **2.82:1** (below the 3:1 non-text bar and the 4.5:1 text bar). Navy `#14213D` on the same coral is **5.67:1**, so navy works as the label on a coral fill. White on coral is the same failing **2.82:1**.

Screens follow the system light and dark setting. The map tiles stay the neutral Positron style so event pins stay easy to see.

## Decision

`apps/mobile/src/theme/theme.ts` holds one semantic palette per scheme. Components read it with `useTheme()` and do not keep their own hex colors.

Bright coral is a fill: buttons, selected segments, selected chips, badges, and event pins. Text, links, the selected tab, and focus rings use a darker coral in light mode and a lighter coral in dark mode.

| Pair | Ratio | Use |
| --- | ---: | --- |
| `#FF6B4A` on `#FFFFFF` | 2.82:1 | Fill only. Not text, not a lone icon on white. |
| `#C2412A` on `#FFFFFF` | 5.14:1 | Light-mode text, links, focus ring. |
| `#C2412A` on `#F4F5F7` | 4.71:1 | Light-mode text on the page. |
| `#C2412A` on `#FFF1ED` | 4.67:1 | Light-mode text on a coral tint. |
| `#14213D` on `#FF6B4A` | 5.67:1 | Label on a primary button. |
| `#14213D` on `#FF8164` | 6.52:1 | Label on the hover fill. |
| `#14213D` on `#F06042` | 4.91:1 | Label on the pressed fill. |
| `#FF8A70` on `#121417` | 8.01:1 | Dark-mode text and links. |
| `#FF8A70` on `#1C1F26` | 7.16:1 | Dark-mode text on a surface. |
| `#FF8A70` on `#352836` | 6.05:1 | Dark tonal controls. |
| `#FF8A70` on `#262B36` | 6.16:1 | Dark raised surfaces. |
| `#535C70` on `#E8EAF0` | 5.57:1 | Light disabled controls. |
| `#B0B9CB` on `#303644` | 6.13:1 | Dark disabled controls. |
| `#FF6B4A` on `#121417` | 6.55:1 | Primary fill still reads on the dark page. |
| `#FFFFFF` on `#14213D` | 15.97:1 | Text on navy brand surfaces. |
| `#FFFFFF` on `#C2410C` | 5.18:1 | Label on an incident fill. |
| `#9A3412` on `#FFF7ED` | 6.88:1 | Light-mode incident text. |
| `#FDBA74` on `#2A211C` | 9.34:1 | Dark-mode incident text. |
| `#0F7A56` on `#E5F7EF` | 4.79:1 | Light-mode success text. |
| `#7DDEA8` on `#143028` | 8.69:1 | Dark-mode success text. |
| `#92400E` on `#FFF4D6` | 6.47:1 | Light-mode warning, including the demo banner. |
| `#F6C56B` on `#3A2C14` | 8.46:1 | Dark-mode warning. |
| `#A33333` on `#FDECEC` | 5.97:1 | Light-mode danger text. |
| `#F0A8A4` on `#3A1C1C` | 7.96:1 | Dark-mode danger text. |

`apps/mobile/src/theme/theme.test.ts` checks these floors on every run.

Event pins and event-only cluster bubbles are `#FF6B4A`, with navy count text. Incident-only clusters use `#C2410C` with white text. A cluster that mixes events and incidents uses navy `#14213D` with white text. Incident pins stay `#C2410C`. Category colors remain on cover art only. Navy is the splash color and the page behind sign-in cards. Discover's map and lists stay on neutral greys.

## Consequences

- A selected tab icon is the darker (or, in dark mode, lighter) coral, not the bright fill, because the bright coral fails 3:1 on the tab surface.
- Button labels stay navy on coral in both schemes.
- Changing a token updates web and native together, including the Pages demo and happengo.app, because they are this Expo app.
