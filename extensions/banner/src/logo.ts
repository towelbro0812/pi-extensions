import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { metalPainter } from "./appearance.ts";

// User-approved artwork. Spaces and half blocks are part of the design.
export const LOGO = [
	"▀▀▀█ ▄█▄   ▄█▄      █  ▀▀▀▀  █     ▀█▀▀█▀",
	"   █  ▀     ▀   ▄  █   ▄▄ ▄  █      █  █",
	"   █  █▄   ▄█  ▄▀▄▀          █      █  █ ▄",
	"   ▀   ▀▀▀▀▀  ▀  ▀     ▀▀▀▀  ▀ ▀▀   ▀  ▀▀",
] as const;

export const LOGO_WIDTH = Math.max(...LOGO.map(visibleWidth));

export function renderBanner(width: number, theme: Theme): string[] {
	if (width <= 0) return [];
	const body = (text: string) => theme.fg("text", text);
	const detail = metalPainter(theme);

	// Never clip the full artwork: use a readable wordmark on narrow terminals.
	if (width < LOGO_WIDTH) {
		return [truncateToWidth(body("towel ") + detail("π"), width, "")];
	}

	return LOGO.map((line, row) => {
		let rendered = "";
		for (let column = 0; column < line.length; column++) {
			const star = row < 2 && ((column >= 5 && column <= 7) || (column >= 11 && column <= 13));
			const start = star ? (column < 8 ? 5 : 11) : 35;
			rendered += star || column >= 34
				? detail(line[column], column - start, star ? 3 : 7)
				: body(line[column]);
		}
		return rendered;
	});
}
