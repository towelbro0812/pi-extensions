import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { renderBanner } from "./logo.ts";
import { metalPainter } from "./appearance.ts";

export interface BannerInfo {
	version: string;
	model?: string;
	thinking?: string;
	cwd: string;
}

// Metadata can contain line breaks or terminal controls; never let it alter the frame.
const singleLine = (text: string) => text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/[\x00-\x1f\x7f-\x9f]/g, " ");

export function renderHeader(width: number, theme: Theme, info: BannerInfo): string[] {
	if (width < 12) return renderBanner(width, theme);
	const frame = metalPainter(theme);
	const muted = (text: string) => theme.fg("muted", text);
	const dim = (text: string) => theme.fg("dim", text);
	const fit = (text: string, columns: number) => truncateToWidth(text, columns, "");
	const pad = (text: string, columns: number) => {
		const clipped = fit(text, columns);
		return clipped + " ".repeat(Math.max(0, columns - visibleWidth(clipped)));
	};
	const center = (text: string, columns: number) => {
		const clipped = fit(text, columns);
		const left = Math.max(0, Math.floor((columns - visibleWidth(clipped)) / 2));
		return pad(" ".repeat(left) + clipped, columns);
	};

	const inner = width - 2;
	const sidebar = width >= 80;
	const rightWidth = sidebar ? 25 : 0;
	const leftWidth = sidebar ? inner - rightWidth - 3 : inner;
	const logo = renderBanner(Math.max(0, leftWidth - 2), theme);
	const model = [info.model || "No model selected", info.thinking && `${info.thinking} effort`].filter(Boolean).join(" · ");
	const left = [
		"",
		...logo.map((line) => pad(line, Math.max(...logo.map(visibleWidth)))),
		"",
		muted("Stay cozy. Build boldly."),
		muted(singleLine(model)),
		dim(singleLine(info.cwd)),
		"",
	];
	const right = [
		"", frame("Welcome"), muted("Ask Pi anything"), frame("─".repeat(rightWidth)),
		frame("Commands"), muted("/model"), muted("/settings"), muted("/banner"), muted("/help"), "",
	];
	const title = fit(` Pi v${singleLine(info.version)} `, inner - 2);
	const top = frame("╭─") + muted(title) + frame("─".repeat(Math.max(0, inner - 1 - visibleWidth(title)))) + frame("╮");
	const lines = [top];
	for (let row = 0; row < Math.max(left.length, sidebar ? right.length : 0); row++) {
		const content = center(left[row] ?? "", leftWidth);
		lines.push(frame("│") + content + (sidebar ? " " + frame("│") + " " + pad(right[row] ?? "", rightWidth) : "") + frame("│"));
	}
	lines.push(frame("╰" + "─".repeat(inner) + "╯"));
	return lines;
}
