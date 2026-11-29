import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { contextSegment, location, singleLine, usageSegments } from "./display.ts";
import { fitRow, type Segment } from "./layout.ts";
import { parseGitStatus, type GitSummary } from "./git.ts";
import { installThemedEditor } from "./editor.ts";

export default function footerExtension(pi: ExtensionAPI) {
	let redraw: (() => void) | undefined;
	let refreshTimer: ReturnType<typeof setTimeout> | undefined;
	let git: GitSummary | undefined;
	let controller: AbortController | undefined;
	let refreshing = false;
	let pending = false;
	let current: ExtensionContext | undefined;
	let restoreEditor: (() => void) | undefined;

	function cleanup() {
		restoreEditor?.(); restoreEditor = undefined;
		controller?.abort(); controller = undefined;
		if (refreshTimer) clearTimeout(refreshTimer);
		refreshTimer = undefined; current = undefined; redraw = undefined;
	}
	async function refreshGit() {
		if (!current || !controller || controller.signal.aborted) return;
		if (refreshing) { pending = true; return; }
		refreshing = true;
		const active = controller;
		try {
			const result = await pi.exec("git", ["--no-optional-locks", "status", "--porcelain=v2", "--branch", "--untracked-files=normal"], {
				cwd: current.sessionManager.getCwd(), timeout: 3000, maxBuffer: 1024 * 1024, signal: active.signal,
			});
			if (!active.signal.aborted) {
				git = result.code === 0 && !result.truncated ? parseGitStatus(result.stdout) : undefined;
				redraw?.();
			}
		} catch { if (!active.signal.aborted) git = undefined; }
		finally {
			refreshing = false;
			if (pending && !active.signal.aborted) { pending = false; scheduleGit(); }
		}
	}
	function scheduleGit() {
		if (!current || refreshTimer) return;
		refreshTimer = setTimeout(() => { refreshTimer = undefined; void refreshGit(); }, 300);
		refreshTimer.unref?.();
	}

	pi.on("session_start", (_event, ctx) => {
		if (ctx.mode !== "tui") return;
		current = ctx;
		controller = new AbortController();
		ctx.ui.setFooter((tui, theme, footerData) => {
			redraw = () => tui.requestRender();
			let disposed = false;
			const unsubscribe = footerData.onBranchChange(() => { scheduleGit(); redraw?.(); });
			let cacheKey = "";
			let stats: Segment[] = [];
			return {
				render(width: number): string[] {
					if (width < 1) return ["", ""];
					const sm = ctx.sessionManager;
					const path = location(sm.getCwd());
					const top: Segment[] = [{ text: theme.fg("accent", singleLine(path)), compact: theme.fg("accent", singleLine(path.split("/").pop() || path)), priority: 9 }];
					const branch = git?.branch ?? footerData.getGitBranch();
					if (branch) top.push({ text: theme.fg("warning", ` ${singleLine(branch)}`), priority: 5 });
					if (git) {
						const flags = [
							git.staged && theme.fg("success", `+${git.staged}`), git.modified && theme.fg("warning", `!${git.modified}`),
							git.untracked && theme.fg("muted", `?${git.untracked}`), git.conflicts && theme.fg("error", `×${git.conflicts}`),
							git.ahead && `↑${git.ahead}`, git.behind && `↓${git.behind}`,
						].filter(Boolean).join(" ");
						if (flags) top.push({ text: `[${flags}]`, priority: 4 });
					}
					const name = sm.getSessionName();
					if (name) top.push({ text: theme.fg("muted", singleLine(name)), priority: 0 });
					const model = ctx.model;
					const bottom: Segment[] = [{ text: theme.fg("text", singleLine(model?.name || model?.id || "no-model")), priority: 8 }];
					if (model?.provider) bottom.unshift({ text: theme.fg("mdLink", singleLine(model.provider)), priority: 0 });
					if (model?.reasoning) bottom.push({ text: theme.getThinkingBorderColor(ctx.thinkingLevel || "off")(ctx.thinkingLevel || "off"), priority: 4 });
					const statuses = [...footerData.getExtensionStatuses()].sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => singleLine(text)).filter(Boolean);
					if (statuses.length) bottom.push({ text: statuses.map((text) => `${text}\x1b[0m`).join(" "), priority: 10 });
					// Session entries are append-only. Avoid rescanning usage on stream frames.
					const key = `${sm.getSessionId()}:${sm.getLeafId()}:${sm.getEntries().length}`;
					if (key !== cacheKey) { cacheKey = key; stats = usageSegments(ctx, theme); }
					return [fitRow(top, [contextSegment(ctx, theme)], width), fitRow(bottom, stats, width)];
				},
				invalidate() { cacheKey = ""; },
				dispose() {
					if (disposed) return;
					disposed = true;
					unsubscribe(); cleanup();
				},
			};
		});
		restoreEditor = installThemedEditor(ctx);
		void refreshGit();
	});
	pi.on("agent_settled", () => { scheduleGit(); redraw?.(); });
	pi.on("tool_execution_end", scheduleGit);
	pi.on("user_bash", scheduleGit);
	pi.on("model_select", () => redraw?.());
	pi.on("thinking_level_select", () => redraw?.());
	pi.on("session_shutdown", cleanup);
}
