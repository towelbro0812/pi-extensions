# Approval

Choose how Pi approves tool calls. **Auto** is the default unless you already have a saved mode.

## Install

From the repo root, run `pi install ./extensions/approval` for Approval only. For the full collection, see [install from GitHub](../../README.md#install). Install one or the other, not both. Run `/reload` after installation or source changes.

## Commands

| Command | What it does |
|---|---|
| `/approval` | Open settings for mode, risk threshold, and save scope |
| `/approval auto` | Let local rules and the current model decide when to ask |
| `/approval ask` | Confirm every tool call |
| `/approval yolo` | Run tools without confirmation |
| `/approval check` | Test model review without running a tool; uses tokens |

## How Auto works

| Action | Examples |
|---|---|
| **Ask directly** | Recognized deletion or data clearing, changes to Approval settings, recognizable secrets or credential paths |
| **Ask the model** | Ordinary edits, Git operations, privilege changes, scripts, and HTTP requests |
| **Allow directly** | Non-sensitive project-local reads and simple queries like `pwd` |

The model considers what you authorized and the likely impact. A score at or above **70** (the default threshold), or a review failure, requires confirmation. If there is no interactive UI, calls requiring confirmation are blocked.

**Allow** approves one call. **Auto for this session** also switches the current session to Auto without saving. **Deny** or Esc blocks the call.

## Settings

Startup mode precedence: `--approval-mode` > project config > global config > Auto. The threshold uses project config, then global config, then 70. Invalid startup settings fall back to ASK.

| Scope | File |
|---|---|
| Project | `<cwd>/.pi/approval-mode.json` |
| Global | `~/.pi/approval-mode.json` (parent of Pi's agent directory) |

If the working directory is itself `.pi`, the project file is placed directly there. Mode commands like `/approval auto` save globally; use the settings popup to save at project scope. A config can look like `{"mode":"auto","riskThreshold":70}`.

## Limits

Approval is not a sandbox. It does not intercept user-entered `!` / `!!` commands. Local rules do not parse every shell form, and model review can be wrong. Review sends tool arguments and recent conversation context to your current model's provider; recognizable secrets are screened on a best-effort basis. Use ASK when every tool call needs confirmation.

See the [workspace test command](../../README.md#tests).
