import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { loadMode, loadRiskThreshold, normalizeMode, persistMode, type ApprovalMode } from "./config.ts";
import { createApprovalFooter } from "./footer.ts";
import { gateToolCall } from "./policy.ts";
import { openApprovalSettings } from "./settings.ts";
import { reviewToolCall, scoreNeedsApproval } from "./reviewer.ts";
import { classifyReviewError, describeReviewError, ReviewError } from "./review-errors.ts";
import { MODE_LABELS } from "./ui.ts";
import type { ApprovalDetails } from "./confirmation.ts";

const USAGE = "/approval — settings · /approval yolo|auto|ask · /approval check";

export async function runApprovalCheck(ctx: ExtensionContext, loadThreshold = loadRiskThreshold): Promise<void> {
	const started = Date.now();
	ctx.ui.notify("Checking Auto review with the current model. No tools will run.", "info");
	try {
		let threshold: number;
		try { threshold = await loadThreshold(ctx.cwd); } catch { throw new ReviewError("config"); }
		const result = await reviewToolCall({ type: "tool_call", toolCallId: "approval-check", toolName: "read", input: { path: "README.md" } }, ctx, threshold);
		const decision = scoreNeedsApproval(result.riskScore, threshold) ? "Ask user" : "Allow";
		ctx.ui.notify(`Review passed · ${((Date.now() - started) / 1000).toFixed(1)}s\nSimulated read · Risk ${result.riskScore}/100 · Threshold ${threshold} · ${decision}\n${result.reason}\nNo tools were executed.`, "info");
	} catch (error) {
		ctx.ui.notify(describeReviewError(classifyReviewError(error)), "error");
	}
}

export default function approvalModeExtension(pi: ExtensionAPI) {
	let currentMode: ApprovalMode = "ask";
	const footer = createApprovalFooter(() => currentMode);

	async function showSettings(ctx: ExtensionContext): Promise<void> {
		if (!ctx.hasUI) {
			ctx.ui.notify(`Mode: ${MODE_LABELS[currentMode]}\n${USAGE}`, "info");
			return;
		}
		const mode = await openApprovalSettings(ctx, currentMode);
		if (!mode) return;
		currentMode = mode;
		footer.redraw(ctx);
	}

	async function setMode(mode: ApprovalMode, ctx: ExtensionContext): Promise<void> {
		currentMode = mode;
		footer.redraw(ctx);
		try {
			await persistMode(mode);
		} catch {
			ctx.ui.notify("Mode changed for this session, but global settings could not be saved.", "warning");
			return;
		}
		const detail = mode === "auto" ? "Fast rules, then model review when uncertain. Thinking off."
			: mode === "ask" ? "Confirm every tool call." : "All tool calls run without approval.";
		ctx.ui.notify(`${MODE_LABELS[mode]} · ${detail}`, "info");
	}

	pi.registerFlag("approval-mode", { description: "Startup approval mode: yolo | auto | ask", type: "string" });

	// One command in the slash menu; settings are the default view.
	pi.registerCommand("approval", {
		description: "Tool approval settings · YOLO / Auto / ASK",
		getArgumentCompletions: (prefix) => {
			const actions = ["yolo", "auto", "ask", "check"].filter((action) => action.startsWith(prefix.toLowerCase()));
			return actions.length ? actions.map((action) => ({ value: action, label: action })) : null;
		},
		handler: async (args, ctx) => {
			const action = args.trim().toLowerCase();
			if (!action) return showSettings(ctx);
			if (action === "check") return runApprovalCheck(ctx);
			const mode = normalizeMode(action);
			if (mode) return setMode(mode, ctx);
			ctx.ui.notify(`Unknown approval action.\n${USAGE}`, "error");
		},
	});

	pi.on("session_start", async (_event, ctx) => {
		try {
			currentMode = await loadMode(ctx.cwd, pi.getFlag("approval-mode"));
		} catch {
			currentMode = "ask";
			ctx.ui.notify("Could not load approval settings. Using ASK for safety.", "warning");
		}
		footer.install(ctx);
	});

	pi.on("session_shutdown", (_event, ctx) => footer.dispose(ctx));

	pi.on("tool_call", async (event, ctx) => {
		if (currentMode === "yolo") return;
		const confirm = ctx.hasUI ? (title: string, message: string, details?: ApprovalDetails) => footer.confirm(ctx, title, message, details, () => {
			currentMode = "auto";
			footer.redraw(ctx);
		}) : undefined;
		const shouldBlock = await gateToolCall(event, currentMode, ctx, confirm);
		if (!shouldBlock) return;
		return {
			block: true,
			reason: currentMode === "ask" ? `user denied: ${event.toolName}` : `approval gate blocked: ${event.toolName}`,
		};
	});
}
