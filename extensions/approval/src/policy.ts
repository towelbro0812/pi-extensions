import type { ExtensionContext, ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { loadRiskThreshold, type ApprovalMode } from "./config.ts";
import { reviewToolCall, scoreNeedsApproval, type ReviewResult } from "./reviewer.ts";
import { classifyReviewError, describeReviewError, ReviewError } from "./review-errors.ts";
import { quickAssessToolCall } from "./quick-policy.ts";

import type { ApprovalDetails } from "./confirmation.ts";

type Confirm = (title: string, message: string, details?: ApprovalDetails) => Promise<boolean>;
type Reviewer = (event: ToolCallEvent, ctx: ExtensionContext, threshold: number) => Promise<ReviewResult>;

export interface GateDependencies {
	review?: Reviewer;
	loadThreshold?: (cwd: string) => Promise<number>;
}

export async function gateToolCall(
	event: ToolCallEvent,
	mode: ApprovalMode,
	ctx: ExtensionContext,
	confirm?: Confirm,
	dependencies: GateDependencies = {},
): Promise<boolean> {
	if (mode === "yolo") return false;
	if (ctx.signal?.aborted) return true;
	const operation = `${event.toolName}\n${JSON.stringify(event.input, null, 2)}`;
	const ask = async (title: string, reason: string): Promise<boolean> => {
		if (ctx.signal?.aborted || !confirm) return true;
		const approved = await confirm(title, `${reason}\n\n${operation}\n\nAllow this operation?`, { toolName: event.toolName, input: event.input, reason });
		return ctx.signal?.aborted || !approved;
	};
	if (mode === "ask") return ask("ASK · Approval required", "Every tool call requires your approval.");

	const quick = await quickAssessToolCall(event, ctx.cwd);
	if (ctx.signal?.aborted) return true;
	if (quick.action === "confirm") return ask("Auto · Risky operation", quick.reason);
	if (quick.action === "allow") return false;

	let threshold: number;
	let result: ReviewResult;
	try {
		try {
			threshold = await (dependencies.loadThreshold ?? loadRiskThreshold)(ctx.cwd);
		} catch { throw new ReviewError("config"); }
		result = await (dependencies.review ?? reviewToolCall)(event, ctx, threshold);
	} catch (error) {
		return ask("Auto · Review unavailable", describeReviewError(classifyReviewError(error)));
	}
	if (ctx.signal?.aborted) return true;
	if (!scoreNeedsApproval(result.riskScore, threshold)) return false;
	const risk = `Risk: ${result.riskScore}/100 · Threshold: ${threshold}`;
	const heading = ctx.mode === "tui" ? ctx.ui.theme.bold(ctx.ui.theme.fg("warning", risk)) : risk;
	return ask("Auto · Model review", `${heading}\nReason: ${result.reason}`);
}
