# pi-extensions

A personal collection of independently usable Pi extensions.

| Extension | Description | Usage |
|---|---|---|
| [Approval](extensions/approval/README.md) | Tool approvals with YOLO, Auto, and ASK modes | `/approval` |
| [Footer](extensions/footer/README.md) | Dashboard footer with Git, context, usage, inline statuses, and a theme-accent input frame | Automatic |
| [Banner](extensions/banner/README.md) | Framed welcome card with a theme-colored Towel logo and metallic gradients | `/banner` |

## Install

Install the full collection from GitHub:

```bash
pi install git:github.com/towelbro0812/pi-extensions
```

From this checkout:

```bash
cd /path/to/pi-extensions
# All extensions
pi install .

# Or install one extension
pi install ./extensions/approval
pi install ./extensions/footer
pi install ./extensions/banner
# Optional palettes when installing extensions separately
pi install ./themes
```

Do not install the collection and its child packages together; this can load extensions twice. Use `pi config` to choose enabled resources, then run `/reload`.

Approval works without Footer. Footer only changes layout, placing Approval and other extension statuses on the second row.

## Appearance

The full collection includes [towel-gold and towel-silver](themes/README.md), two dark themes with a muted blue foundation. After `/reload`, choose one in `/settings` → **Theme**. Banner and Footer follow that selection together; neither extension owns a palette or requires the other.

Edit `vars.metal` in the selected theme JSON to change their shared accent, or `vars.text` for the main text brightness. `/banner` controls visibility only. Other Pi themes also work.

## Tests

Run all offline tests using an installed Pi package:

```bash
pnpm test /absolute/path/to/node_modules/@earendil-works/pi-coding-agent
```

Alternatively set `PI_AGENT_PACKAGE` and run `pnpm test`. Model requests are mocked; sample dangerous commands are never executed.
