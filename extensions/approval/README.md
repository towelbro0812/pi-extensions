# Approval

Tool approvals for Pi with **YOLO / Auto / ASK** modes.

## Install

From the repository root:

```bash
pi install ./extensions/approval
```

Or install the full collection with `pi install .`, but not both. Run `/reload` after installation or source changes.

## Commands

| Command | Action |
|---|---|
| `/approval` | Open settings |
| `/approval auto` | Allow safe calls, ask for known risks, review uncertain calls with the current model |
| `/approval ask` | Confirm every tool call, including reads |
| `/approval yolo` | Run tools without approval |
| `/approval check` | Test model review without executing a tool; uses tokens |

Set the startup mode with `pi --approval-mode auto`.

## Settings

Open `/approval` to choose the mode, risk threshold (0–100), and global or project save scope. In the TUI, use ↑↓ to move, ←→/Space to change, type to filter, Enter to save, and Esc to discard the draft. On Risk threshold, ←→/Space opens numeric editing (Enter applies the number; Esc goes back). RPC dialogs use **Save & apply**. The TUI uses a popup, RPC uses plain-text dialogs, and headless runs cannot open settings.

Confirmations sit in the bottom input area, not a floating overlay. Tool parameters are shown as readable fields, with multiline content and nested edits expanded. Tool headings use Nerd Font icons and tool-specific colors inspired by pi-tidy, with a neutral frame and readable text. The card is scrollable: ←→ selects **Allow / Auto for this session / Deny**, Enter confirms, and Esc denies. The TUI defaults to Allow; Esc and cancellation still deny. Allow approves only this call; Auto approves this call and switches the current session to Auto without saving global settings. Future risky calls can still require confirmation. RPC uses a plain-text selection dialog.

Review follows Pi's current model with thinking off. Reasons follow the latest user's language and writing system when identifiable; interface labels remain English. Some providers may not fully disable reasoning.

The mode badge is published through `setStatus("approval", ...)`. A pending confirmation highlights it. Pi's native footer shows it on a separate row; the optional [Footer extension](../footer/README.md) places it inline on the second row.

## How Auto works

| Call type | Action | Examples |
|---|---|---|
| Known risky or sensitive | Ask directly; no model request | Deletion, privilege elevation, permissions, Git history changes/publishing, credentials, approval settings |
| Clearly safe | Allow directly; no model request | Non-sensitive project-local reads/listings, a small literal Bash allowlist such as `pwd` and `ls -la` |
| Uncertain | Model review | Writes, edits, scripts, compound commands, Git queries, external reads, custom tools |

Local rules are conservative, not a complete shell parser. Read fast paths resolve canonical paths to avoid allowing symlinks to sensitive or external targets.

Model review returns a risk score and explanation. The default threshold is **70**:

```text
score < threshold  → allow
score >= threshold → ask
```

The score measures the need for additional approval given the user's authorization, not a calibrated danger probability. The threshold affects only model review; known-risk rules still ask directly.

### Review scope and failures

- Review uses the active branch with compaction/context edits applied, current system instructions, the latest **two actual user interactions**, a few recent assistant/tool snippets, and complete tool input.
- Input is capped at **16,000 characters**, less for small-context models. Required content that cannot fit triggers manual approval instead of being truncated. Historical thinking and image data are excluded.
- Reviews have no tool access, a **30-second deadline**, up to 1,024 output tokens, and no automatic retries. Cancelling the operation cancels review.
- Invalid configuration, unavailable models, request failures, and malformed responses fall back to manual approval. Without interactive UI, calls needing approval are blocked.
- Uncertain calls add latency and cost. Review usage is not currently included in native footer totals. Use `/approval check` to diagnose review connectivity.

## Configuration

```json
{
  "mode": "auto",
  "riskThreshold": 70
}
```

| Scope | Path |
|---|---|
| Global | `~/.pi/approval-mode.json` (the parent of Pi's configured agent directory) |
| Project | `<cwd>/.pi/approval-mode.json` |

If cwd is itself `.pi`, its config is used directly.

- **Startup mode:** CLI flag > project mode > global mode > `yolo`. Within each scope, `mode` (legacy `approvalMode`) takes precedence over `defaultMode`.
- **Threshold:** project > global > 70.
- `/approval auto|ask|yolo` changes the current mode and saves it globally. Project settings can override it after reload; use the settings popup to save at project scope.
- Invalid startup settings fall back to ASK. Invalid thresholds force approval in the model layer; local fast rules still apply.
- Legacy `full` maps to `yolo`; `rules` maps to `auto`. Old custom rules are preserved in config but no longer evaluated.

## Safety limits

This is an approval aid, **not a sandbox**. Models can misjudge or be influenced by prompt injection, and the two-turn review window can miss older restrictions. Use ASK when every tool call needs confirmation.

Review context and tool arguments are sent to the selected model's provider and may contain sensitive data. Parallel sibling calls may not see each other's results. Approval intercepts `tool_call` only, not user-entered `!`/`!!` commands or code run directly by other extensions.

## Tests

See the [workspace test command](../../README.md#tests).
