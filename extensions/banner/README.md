# Banner

A rounded welcome card with the original Towel wordmark and mathematical π, using the user-approved four-row half-block artwork.

- Theme-accent metallic gradient frame with the Pi version in the top border.
- Centered theme-text logo, with matching accent-gradient eyes and π.
- Tagline, current model/thinking level, and working directory below the logo.
- Welcome and command sidebar on terminals at least 80 columns wide.

## Install

```bash
pi install ./extensions/banner
```

Run `/reload`. Do not install both this package and the full collection.

## Usage

- `/banner`: choose on/off.
- `/banner on`: show the Towel welcome card (default).
- `/banner off`: restore Pi's built-in header, including its keybinding hints.

Choose **towel-gold** or **towel-silver** in `/settings` → **Theme** to change colors for both Banner and Footer. The full collection includes these themes; standalone users can install the [theme package](../../themes/README.md) separately. Other Pi themes work too.

Only visibility is saved in the current session branch and restored on reload/resume. Old saved gold/silver choices migrate to enabled without overriding the active theme. The former `/banner gold|silver` commands now show guidance to use `/settings`.

Banner owns no palette settings and does not change the active Pi theme or global settings.

The full logo uses 41 columns and four terminal rows (3.5 visible rows), inside a padded card. Below 80 columns the sidebar is omitted. When the logo cannot fit, the card uses `towel π` instead of cropping the artwork; extremely narrow terminals show only the wordmark. Uses Unicode block elements; no Nerd Font required. The wordmark uses the theme's `text` color, while eyes, π, and frames derive gradients from `accent`, adapting their shading to light/dark appearance. Gradients are rendered per character using Pi's terminal color handling; truecolor terminals provide the smoothest result. Actual glyph shapes depend on your terminal font.

Replaces the startup header only; no footer, editor, working indicator, messages, or model context changes. Avoid enabling another header replacement at the same time. If startup headers are hidden by your settings, enable them to see the banner.

## Tests

See the [workspace test command](../../README.md#tests).
