import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ApprovalMode } from "./config.ts";
import { MODE_LABELS, modeBadge } from "./ui.ts";
import { confirmApproval, type ApprovalDetails } from "./confirmation.ts";

const STATUS_KEY = "approval";

// Publish status only; the native footer or a separate footer extension owns layout.
export function createApprovalFooter(getMode: () => ApprovalMode) {
	let pendingApprovals = 0;

	function redraw(ctx: ExtensionContext): void {
		if (!ctx.hasUI) return;
		const mode = getMode();
		const text = ctx.mode === "tui"
			? modeBadge(ctx.ui.theme, mode, pendingApprovals > 0)
			: `[${MODE_LABELS[mode]}]`;
		ctx.ui.setStatus(STATUS_KEY, text);
	}

	async function confirm(ctx: ExtensionContext, title: string, message: string, details?: ApprovalDetails, onAuto?: () => void): Promise<boolean> {
		pendingApprovals++;
		redraw(ctx);
		try {
			return await confirmApproval(ctx, title, message, details, onAuto);
		} finally {
			pendingApprovals--;
			redraw(ctx);
		}
	}

	function dispose(ctx: ExtensionContext): void {
		if (ctx.hasUI) ctx.ui.setStatus(STATUS_KEY, undefined);
	}

	return { install: redraw, confirm, redraw, dispose };
}
