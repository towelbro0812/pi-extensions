import { homedir } from "node:os";
import type { ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import type { Segment } from "./layout.ts";

export const singleLine = (text: string): string => text.replace(/[\r\n\t]/g, " ").replace(/ +/g, " ").trim();
export const tokens = (n: number): string => n < 1000 ? `${n}` : n < 1000000 ? `${+(n / 1000).toFixed(1)}k` : `${+(n / 1000000).toFixed(1)}M`;

export function contextSegment(ctx: ExtensionContext, theme: Theme): Segment {
	const usage = ctx.getContextUsage();
	const window = usage?.contextWindow ?? ctx.model?.contextWindow ?? 0;
	const percent = usage?.percent;
	const known = typeof percent === "number" && Number.isFinite(percent);
	const value = known ? Math.max(0, Math.min(100, percent)) : 0;
	const color = value >= 90 ? "error" : value >= 70 ? "warning" : "success";
	const pct = known ? `${percent.toFixed(1)}%` : "?%";
	const filled = Math.round(value / 100 * 10);
	const bar = theme.fg(color, "█".repeat(filled)) + theme.fg("dim", "░".repeat(10 - filled));
	return {
		text: `[${bar}] ${theme.fg(color, pct)} · ${usage?.tokens == null ? "?" : tokens(usage.tokens)}/${tokens(window)}`,
		compact: theme.fg(color, pct), priority: 6,
	};
}

export function location(cwd: string): string {
	const home = homedir().replace(/\\/g, "/");
	const path = cwd.replace(/\\/g, "/");
	return path === home ? "~" : path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/** Session-wide billed usage, including tools, compaction, summaries and cache warming. */
export function usageSegments(ctx: ExtensionContext, theme: Theme): Segment[] {
	let input = 0, output = 0, read = 0, write = 0, cost = 0;
	let hit: number | undefined;
	for (const entry of ctx.sessionManager.getEntries()) {
		const usage = entry.type === "message"
			? (entry.message.role === "assistant" || entry.message.role === "toolResult" ? entry.message.usage : undefined)
			: (entry.type === "usage" || entry.type === "compaction" || entry.type === "branch_summary" ? entry.usage : undefined);
		if (!usage) continue;
		input += usage.input; output += usage.output; read += usage.cacheRead; write += usage.cacheWrite; cost += usage.cost.total;
		if (entry.type === "message" && entry.message.role === "assistant") {
			const prompt = usage.input + usage.cacheRead + usage.cacheWrite;
			hit = prompt > 0 ? usage.cacheRead / prompt * 100 : undefined;
		}
	}
	const result: Segment[] = [
		{ text: theme.fg("accent", ` ${tokens(input + read + write)}`), priority: 2 },
		{ text: theme.fg("success", ` ${tokens(output)}`), priority: 3 },
	];
	if ((read || write) && hit !== undefined) result.push({ text: theme.fg("success", ` ${hit.toFixed(1)}%`), priority: 1 });
	result.push({ text: theme.fg("warning", ` ${cost.toFixed(3)}`), priority: 2 });
	return result;
}
