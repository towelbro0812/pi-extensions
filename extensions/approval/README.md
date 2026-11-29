# Approval Mode

A tool-approval extension for Pi: **YOLO / Auto / ASK**.

From this directory, run `pi install .` to install Approval independently. From the monorepo root, run `pi install .` for the collection or `pi install ./extensions/approval` for only this extension. Do not install both at once. The package manifest points to `src/index.ts`; no build step is required. Run `/reload` after updating.

## One command

| Command | Action |
|---|---|
| `/approval` | Open settings |
| `/approval auto` | Use local rules, then model review for uncertain calls |
| `/approval ask` | Confirm every tool call, including reads |
| `/approval yolo` | Run tools without interception |
| `/approval check` | Test model review without executing a tool; uses tokens |

Only **`/approval`** is registered in the slash menu. The old `/approval-mode`, `/approval-settings`, and `/approval-check` commands have been consolidated into this entry.

The startup flag remains unchanged:

```bash
pi --approval-mode auto
```

## Settings and appearance

Open `/approval` to edit:

- **Approval mode** — YOLO, Auto, or ASK.
- **Risk threshold** — 0–100, including decimals. Lower values ask more often in the model-review layer.
- **Save scope** — global or project; the destination path is displayed.
- **Review model** — follows Pi's current `/model` selection.
- **Review thinking** — fixed off; does not change the main conversation's thinking level.

The TUI settings open as a **centered popup** over the conversation. Use arrow keys to navigate and Enter/Space to edit. Threshold input stays inside the same popup, with inline validation and proper cursor focus. Enter applies the threshold to the draft; Esc returns to the settings without changing that value. Select **Save & apply** to persist changes. Esc from the settings list discards the entire draft.

Saving writes both mode and threshold to the selected file, preserving unrelated fields. The mode applies to the current session immediately. Thresholds still follow project-over-global precedence; a warning identifies an overridden global value. After reload, startup mode precedence applies again.

The TUI uses theme-aware semantic colors: **Auto** uses the success color, **ASK** the accent color, and **YOLO** the warning color. A pending approval turns the footer badge bold warning. Settings use a bordered popup, colored mode values, and subdued hints. The popup targets 76 columns and adapts to smaller terminals, keeping the selected row visible as the terminal height changes. Labels remain visible without color. RPC uses plain-text menus and dialogs; headless runs cannot open settings.

## Auto: rules first, model second

| Classification | Action | Examples |
|---|---|---|
| Known risky or sensitive | Ask directly; no model call | Deletion, privilege elevation, disk operations, permissions, Git history changes/publishing, package publishing, environment variables, credentials, approval settings |
| Clearly safe | Allow directly; no model call | Non-sensitive project-local `read`/`ls`; a small literal Bash allowlist such as `pwd`, `ls -la`, `whoami`, and static `echo` |
| Uncertain | Review with the current model | Writes, edits, scripts, compound shell commands, Git queries, `grep`/`find`, reads outside the project, custom tools |

Read fast paths check canonical paths to avoid automatically allowing symlinks to external or sensitive targets. The Bash allowlist excludes substitutions, pipelines, redirection, chaining, quoting, and scripts. Risky-command matching is intentionally conservative: keywords in strings/comments and some dry runs may still ask.

### Focused review context

Only uncertain calls make an extra request through Pi's configured model registry and authentication:

1. Use the active branch, respecting compaction and context edits.
2. Keep the **latest two actual user interactions**. Retain their text and current system instructions in full; earlier user/tool history is omitted. Summaries and extension messages do not count as actual user turns.
3. Include up to four recent assistant/tool snippets from that window, about 600 characters each, with explicit omission markers.
4. Preserve the working directory, tool name, and **complete tool input**, including `edit.edits[]`.
5. Cap review input at **16,000 characters**, with a smaller budget for small-context models. Oversized required data asks for manual approval rather than truncating commands or retained user constraints.

Review requests have no tool access, so they cannot execute tools or recursively trigger approval. Historical thinking and image data are excluded; images are marked as unavailable and cannot establish authorization.

### A single decision signal

The model returns only a score and an English explanation:

```json
{
  "riskScore": 30,
  "reason": "The user explicitly authorized cleanup of this disposable test directory."
}
```

The program uses one rule:

```text
score < threshold  -> allow
score >= threshold -> ask
```

The default threshold is **70**. It is supplied to the reviewer. If the model recommends confirmation, its score must reach that threshold; the explanation must agree with the score. Legacy extra approval flags are ignored and cannot override it.

The score measures the need for **additional human approval given the user's authorization and scope**, not a calibrated danger probability or confidence in an answer. Explicitly authorized disposable-directory cleanup can be low risk. Unauthorized destructive actions, exposure of credentials, or unresolved uncertainty should score at or above the threshold.

The threshold affects only model review. Known-risk rules still ask directly. YOLO and ASK are unchanged.

### Thinking, latency, and failures

- Review thinking is off via `streamSimple` with `reasoning: undefined`; the main conversation's thinking level is not inherited or changed. Providers that cannot fully disable reasoning retain their own limitations.
- Each review allows up to 1,024 output tokens, no automatic retries, and a 30-second deadline. Cancelling the active operation cancels review.
- Fast paths use no model tokens. Uncertain calls add latency and cost; their usage is not currently included in native footer totals.
- Unavailable models, failed requests, invalid JSON, truncated output, and invalid thresholds fall back to manual approval. With no interactive UI, calls needing approval are blocked; safe fast paths and accepted low scores can still run.
- Errors expose fixed, actionable English messages and numeric sizes, never raw provider responses or credentials.

Use `/approval check` to diagnose connectivity. It deliberately bypasses fast rules, reviews a simulated read, and reports latency, score, active threshold, and the derived decision. No tool is executed and the mode is unchanged.

Common error codes: `config`, `no_model`, `input_too_large`, `required_context_too_large`, `auth`, `rate_limit`, `provider`, `model_context_limit`, `timeout`, `invalid_response`, and `response_truncated`.

## Configuration

- **Global:** `~/.pi/approval-mode.json` — the parent directory of Pi's agent directory.
- **Project:** `<cwd>/.pi/approval-mode.json`. If cwd itself is `.pi`, use its config directly.
- **Startup mode:** CLI flag > project `mode` (legacy `approvalMode`) > project `defaultMode` > global `mode` (legacy `approvalMode`) > global `defaultMode` > `yolo`.
- **Threshold:** project `riskThreshold` > global `riskThreshold` > 70.
- `/approval auto|ask|yolo` persists global mode, not project settings. Reload still applies the precedence above.
- Invalid startup settings fall back to ASK. Invalid thresholds force confirmation in the model layer; local fast rules still operate.

```json
{
  "mode": "auto",
  "riskThreshold": 70
}
```

Legacy `full` maps to `yolo`; `rules` maps to `auto` and now uses the rules-plus-model pipeline, which may incur model costs. Old custom `rules` arrays are no longer evaluated but are preserved when saving settings. Existing configs are not rewritten automatically. Newly created configs default to YOLO.

## Limits

This is an approval aid, **not an operating-system sandbox**. The fast filter is not a complete shell parser and does not interpret natural-language authorization. Model review sees only two user turns and may miss older restrictions. Use ASK when every operation needs explicit confirmation. Models may misjudge or be influenced by prompt injection.

Review context and tool arguments go to the selected model's provider and may contain sensitive information. Parallel sibling calls may not see each other's results. Only `tool_call` is intercepted, not user-entered `!`/`!!` commands or code executed directly by other extensions.

## Files

| File | Responsibility |
|---|---|
| `src/index.ts` | Single command, startup flag, sessions, tool interception, diagnostic check |
| `src/config.ts` | Config I/O, compatibility, threshold validation, scoped persistence |
| `src/settings.ts` | Settings drafts, validation, save/cancel flow, TUI/RPC views |
| `src/ui.ts` | Shared mode labels and theme-aware presentation |
| `src/footer.ts` | Native footer integration and pending-approval indicator |
| `src/quick-policy.ts` | Conservative rules, safe allowlist, sensitive/canonical path checks |
| `src/reviewer.ts` | Focused context, model request, score parsing, cancellation |
| `src/review-errors.ts` | Safe error classification and messages |
| `src/policy.ts` | Mode handling and layered approval decisions |
| `tests/run.mjs` | Offline regression tests with mocked model requests |

## Tests

Use the installed Pi package without adding local dependencies:

```bash
node tests/run.mjs /absolute/path/to/node_modules/@earendil-works/pi-coding-agent
```

You can also set `PI_AGENT_PACKAGE` to that host directory. If Node can resolve the Pi package from this project, `node tests/run.mjs` works without an explicit path. From the monorepo root, use `pnpm test /absolute/path/to/node_modules/@earendil-works/pi-coding-agent` to run workspace tests.
