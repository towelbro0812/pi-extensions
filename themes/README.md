# Towel themes

Two dark palettes sharing a muted blue foundation and soft gray-white text:

- **towel-gold**: warm gold highlights.
- **towel-silver**: cool silver highlights.

Included when installing the full collection. For independently installed extensions, install the palettes separately:

```bash
pi install ./themes
```

Run `/reload`, then choose **Theme** in `/settings`. Do not install this package together with the full collection, which already exposes the same themes.

## Color ownership

Banner and Footer independently consume the active Pi theme:

| Token | Project usage |
|---|---|
| `accent` | Banner frame, eyes, π, and Footer input frame; metallic gradients are derived from this color |
| `text` | Logo body and primary text |
| `muted` | Supporting information |
| `dim` | Low-emphasis information |
| `mdLink` | Blue links and Footer provider labels |
| `warning` | Orange Footer Git branch/modified-file labels and warning messages |
| `border` | Blue message separators (including pi-tidy's default user-message borders), code/quote borders, and Markdown rules |

To customize the shared metallic color, edit `vars.metal` in the selected JSON. To change the logo/body brightness, edit `vars.text`. Package theme changes require `/reload`.

These are complete Pi themes: selecting one also changes messages, tools, Markdown, and syntax colors. The extensions do not select themes, write global settings, or depend on a particular theme name. They also work with other Pi themes.

Both palettes target dark terminals. They do not force the terminal's default background or configure its font. Their HTML exports use a dark blue background. Gradients look smoothest with truecolor support.
