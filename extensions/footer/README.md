# Footer

A two-row Pi footer with a theme-accent rounded input frame, inspired by [pi-open-tui](https://github.com/OldSuns/pi-open-tui).

## Install

```bash
pi install ./extensions/footer
```

Run `/reload` after installation or source changes. Do not install both this package and the full collection.

## Features

- Working directory, Git branch and file status.
- Context usage bar, tokens, cache-hit rate and cost.
- Model and thinking level, with level-based text colors.
- Inline extension statuses, including Approval.
- Theme-accent metallic gradient input frame with working status embedded in the top border.
- Clockwise orbiting highlight while the native working/status indicator is active; restores the static gradient when cleared (including after cancellation).
- Responsive layout for narrow terminals.

Choose **towel-gold** or **towel-silver** in `/settings` → **Theme** to coordinate the input frame with Banner. The full collection includes both palettes; standalone users can install the [theme package](../../themes/README.md) separately. Colors follow the active theme, including unrelated themes; no Banner dependency or separate palette setting.

The input frame always uses `accent`, independent of thinking/bash mode. Thinking-level labels retain their own semantic colors. While working, the top-border status text and spinner participate in the same traveling accent glow without changing their wording or position. The orbit runs at roughly 14 frames per second, with one lap every 2.6 seconds; its timer exists only while the working/status indicator is attached and is cleared on editor replacement or session shutdown.

Requires a compatible Nerd Font for icons. TUI only; no changes to headers, messages, or tool rendering. Avoid enabling other footer/editor replacements at the same time.

## Tests

See the [workspace test command](../../README.md#tests).
