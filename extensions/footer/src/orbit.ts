import type { Theme } from "@earendil-works/pi-coding-agent";
import { mixColors, parseColor, visibleWidth } from "@earendil-works/pi-tui";

/** One highlight travels clockwise around the actual editor perimeter. */
export function orbitPainter(theme: Theme, phase: number, width: number, height: number) {
	const horizontal = Math.max(1, width - 1), vertical = Math.max(1, height - 1);
	const perimeter = 2 * (horizontal + vertical);
	const accent = theme.colors.accent;
	const base = accent;
	const peak = mixColors(accent, parseColor("#FFFFFF"), theme.appearance === "light" ? 0.35 : 0.72, "srgb");
	return (character: string, x: number, y: number): string => {
		const position = y === 0 ? x : x === width - 1 ? horizontal + y
			: y === height - 1 ? horizontal + vertical + horizontal - x : perimeter - y;
		const offset = ((position / perimeter - phase) % 1 + 1) % 1;
		const distance = Math.min(offset, 1 - offset);
		const glow = Math.exp(-((distance / 0.085) ** 2));
		return theme.style(character, { fg: mixColors(base, peak, glow, "srgb") });
	};
}

/** Keep native text/layout and ANSI attributes; optionally include status glyphs in the glow. */
export function repaintBorder(line: string, y: number, paint: (text: string, x: number, y: number) => string, includeLabel = false): string {
	let x = 0;
	return (line.match(/\x1b\[[0-?]*[ -/]*[@-~]|[^]/gu) ?? []).map((part) => {
		if (part.startsWith("\x1b[")) return part;
		const result = includeLabel || "─╭╮╰╯│".includes(part) ? paint(part, x, y) : part;
		x += visibleWidth(part);
		return result;
	}).join("");
}
