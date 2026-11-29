import type { ExtensionContext, ThemeColor } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { popupFrame } from "./ui.ts";

export interface ApprovalDetails { toolName: string; input: unknown; reason: string }

// Standard Nerd Font tool glyphs, matching pi-tidy's visual vocabulary (no dependency).
export function approvalToolStyle(toolName: string): { icon: string; color: ThemeColor } {
	const tools: Record<string, { icon: string; color: ThemeColor }> = {
		bash: { icon: "󰆍", color: "bashMode" },
		powershell: { icon: "󰨊", color: "mdLink" },
		read: { icon: "", color: "toolTitle" },
		edit: { icon: "", color: "syntaxVariable" },
		write: { icon: "", color: "syntaxVariable" },
		grep: { icon: "", color: "syntaxOperator" },
		find: { icon: "", color: "syntaxOperator" },
		ls: { icon: "", color: "syntaxOperator" },
	};
	return tools[toolName] ?? { icon: "", color: "muted" };
}

const clean = (text: string) => text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");

/** Render argument values as readable fields, without hiding unknown tool parameters. */
export function formatApprovalDetails(details: ApprovalDetails): string[] {
	let input = details.input;
	if (typeof input === "string") {
		try { input = JSON.parse(input); } catch { /* Plain tool input remains visible. */ }
	}
	const lines = [clean(details.toolName), "", "Review", ...clean(details.reason).split("\n"), "", "Parameters"];
	const append = (value: unknown, label: string, depth: number) => {
		const prefix = "  ".repeat(depth);
		if (value !== null && typeof value === "object") {
			lines.push(`${prefix}${clean(label)}`);
			const entries = Object.entries(value);
			if (!entries.length) lines.push(`${prefix}  ${Array.isArray(value) ? "[]" : "{}"}`);
			for (const [key, child] of entries) append(child, Array.isArray(value) ? `#${+key + 1}` : key, depth + 1);
		} else {
			const text = clean(typeof value === "string" ? value : String(value));
			if (text.includes("\n")) {
				lines.push(`${prefix}${clean(label)}`);
				lines.push(...text.split("\n").map((line) => `${prefix}  ${line}`));
			} else lines.push(`${prefix}${clean(label)}: ${text}`);
		}
	};
	if (input !== null && typeof input === "object" && !Array.isArray(input)) {
		for (const [key, value] of Object.entries(input)) append(value, key, 0);
	} else append(input, "input", 0);
	return lines;
}

/** Compact permission card. Allow is selected initially; dismissals and cancellation fail closed. */
export async function confirmApproval(ctx: ExtensionContext, title: string, message: string, details?: ApprovalDetails, onAuto?: () => void): Promise<boolean> {
	if (ctx.signal?.aborted) return false;
	if (ctx.mode !== "tui") {
		if (!onAuto) return ctx.ui.confirm(title, message, { signal: ctx.signal });
		const choice = await ctx.ui.select(`${title}\n${message}`, ["Allow", "Auto for this session", "Deny"], { signal: ctx.signal, blockedKind: "permission" });
		if (ctx.signal?.aborted) return false;
		if (choice === "Auto for this session") onAuto();
		return choice === "Allow" || choice === "Auto for this session";
	}
	let enableAuto = false;
	const approved = (await ctx.ui.custom<boolean>((tui, theme, keys, done) => {
		let selected = 0; // Allow once is the initial selection.
		let offset = 0;
		let maxOffset = 0;
		let page = 1;
		let closed = false;
		const finish = (value: boolean) => {
			if (closed) return;
			closed = true;
			ctx.signal?.removeEventListener("abort", abort);
			enableAuto = value && selected === 1 && !ctx.signal?.aborted;
			done(value && !ctx.signal?.aborted);
		};
		const abort = () => finish(false);
		ctx.signal?.addEventListener("abort", abort, { once: true });
		if (ctx.signal?.aborted) queueMicrotask(abort);
		// Keep tool-controlled escape sequences out of the permission card.
		const body = details ? formatApprovalDetails(details).slice(2) : clean(message).replace(/\n\nAllow this operation\?$/, "").split("\n");
		return {
			render(width: number): string[] {
				const inner = Math.max(1, width - 4);
				const content = body.flatMap((line) => wrapTextWithAnsi(line || " ", inner));
				page = Math.max(1, Math.min(12, Math.min(tui.terminal.rows - 9, Math.floor(tui.terminal.rows * 0.4))));
				maxOffset = Math.max(0, content.length - page);
				offset = Math.max(0, Math.min(maxOffset, offset));
				const rows = content.slice(offset, offset + page).map((line) => {
					if (/^Risk:/.test(line)) return theme.fg("warning", line);
					if (line === "Review") return theme.fg("warning", " Review");
					if (line === "Parameters") return theme.fg("muted", " Parameters");
					const field = line.match(/^(\s*[\w.-]+:)(.*)$/);
					return field ? theme.fg("muted", field[1]) + theme.fg("text", field[2]) : theme.fg("text", line);
				});
				const tool = details ? approvalToolStyle(details.toolName) : { icon: "", color: "warning" as const };
				const heading = details
					? theme.fg(tool.color, `${tool.icon} `) + theme.bold(theme.fg("text", clean(details.toolName))) + theme.fg("muted", ` · ${clean(title)}`)
					: theme.fg("warning", `${tool.icon} `) + theme.bold(theme.fg("text", clean(title)));
				const button = (label: string, selected: boolean, positive: boolean) => selected
					? theme.bold(theme.fg(positive ? "success" : "warning", `[ ${label} ]`))
					: theme.fg("muted", `  ${label}  `);
				return popupFrame(theme, [
					truncateToWidth(heading, inner),
					theme.fg("dim", "─".repeat(inner)),
					...rows,
					...(maxOffset ? [theme.fg("dim", `${offset + 1}–${Math.min(content.length, offset + page)} / ${content.length} · ↑↓ scroll`)] : []),
					"",
					...wrapTextWithAnsi(`${button("Allow", selected === 0, true)}  ${button("Auto for this session", selected === 1, true)}  ${button("Deny", selected === 2, false)}`, inner),
					theme.fg("dim", "←→ choose · Enter confirm · Esc deny"),
				], width, "dim");
			},
			handleInput(data: string) {
				if (keys.matches(data, "tui.select.cancel") || matchesKey(data, "ctrl+c") || data === "n") return finish(false);
				if (keys.matches(data, "tui.select.confirm")) return finish(selected !== 2);
				if (matchesKey(data, "left")) selected = (selected + 2) % 3;
				else if (matchesKey(data, "right") || data === "\t") selected = (selected + 1) % 3;
				else if (keys.matches(data, "tui.select.up")) offset--;
				else if (keys.matches(data, "tui.select.down")) offset++;
				else if (matchesKey(data, "pageup")) offset -= page;
				else if (matchesKey(data, "pagedown")) offset += page;
				offset = Math.max(0, Math.min(maxOffset, offset));
				tui.requestRender();
			},
			invalidate() {},
			dispose() { ctx.signal?.removeEventListener("abort", abort); },
		};
	}, {
		blocked: { kind: "permission", message: title },
	})) === true;
	if (!approved || ctx.signal?.aborted) return false;
	if (enableAuto) onAuto?.();
	return true;
}
