# Themes

All palette colors are complete HSL colors. Use `var(--accent)` for an opaque color and `hsl(from var(--accent) h s l / 0.12)` for a tint. There are no duplicate RGB channel variables. Relative HSL also lets a derived shade follow its source hue, saturation, or lightness without splitting every color into three variables.

## Add a theme

1. Add `<id>.css` here. Apply its variables to both `html[data-theme="<id>"]` and `.theme-picker__swatch[data-theme="<id>"]`.
2. Import it in `index.css`, after `tokens.css`.
3. Add its ID, label, icon, and motion to `registry.ts`. Keep paired light/dark themes in matching positions.

The app imports this directory once. Settings needs no theme-specific changes. Reuse a motion from the registry, or add a named motion to `ThemePicker.css` if the icon needs something new.

## Palette and defaults

`tokens.css` registers the colors that fade on a theme switch and derives everything else from them. `dark.css` is a normal palette and also applies before a theme has been selected.

Every theme sets seven colors: `--page-canvas`, `--surface`, `--text-strong`, `--text-dim`, `--accent`, `--warning` and `--danger`. Keep text and status colors at 4.5:1 or more on `--surface` and `--card`.

Set these only where the palette needs it:

| Token               | Default                                       |
| ------------------- | --------------------------------------------- |
| `--page-background` | `--page-canvas`                               |
| `--card`            | `--surface` tinted with a muted accent        |
| `--line`            | Strong text color at 14%, 18% in light themes |

The picker previews a theme with `--page-canvas` and `--accent`. Set either again on `.theme-picker__swatch[data-theme="<id>"]` when the preview needs something more recognizable.

A theme whose bar has another background than its content sets `--surface`, the text colors, `--accent` and `--warning` again on `.mobile-bottom-bar[data-docked="false"]`. Lines and fills follow.

Swatches apply their own palette and recompute the shared defaults locally, so they remain independent of the active theme. The swatch outline intentionally inherits the active theme from its surrounding tile.

Keep palette-specific layout treatments in the palette file, such as the Osiris header banner. Picker layout, interaction, and keyframes belong in `ThemePicker.css`. Persistence, system preference detection, and theme transitions are applied by `src/lib/theme.ts`.

## Verify

Run `bun run build`, `bun run lint`, and `bunx playwright test --project=chromium -g 'theme|status rows|chrome palette'`. The browser tests check text contrast across all themes, picker independence, palette switching, and status colors. Check the relevant theme tests in Firefox and WebKit when changing shared color expressions or registrations.

Review the grid, mobile agenda, settings picker, and overlays. Keep changed/cancelled states distinguishable and check both the floating and docked mobile toolbar for palettes with contrasting chrome.
