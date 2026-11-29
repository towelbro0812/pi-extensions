import type { Theme } from "@earendil-works/pi-coding-agent";
import { mixColors, parseColor, visibleWidth } from "@earendil-works/pi-tui";

/** Derive a metallic sheen from the active theme; never owns palette selection. */
export function metalPainter(theme: Theme) {
	const accent = theme.colors.accent;
	const dark = parseColor("#000000"), light = parseColor("#FFFFFF");
	const stops = theme.appearance === "light"
		? [mixColors(accent, light, 0.12, "srgb"), mixColors(accent, dark, 0.18, "srgb"), accent]
		: [mixColors(accent, dark, 0.22, "srgb"), mixColors(accent, light, 0.48, "srgb"), mixColors(accent, dark, 0.12, "srgb")];
	return (text: string, offset = 0, span = visibleWidth(text)): string => {
		let column = offset;
		return Array.from(text, (character) => {
			const t = span <= 1 ? 0.5 : Math.max(0, Math.min(1, column / (span - 1)));
			const color = t <= 0.5 ? mixColors(stops[0], stops[1], t * 2, "srgb")
				: mixColors(stops[1], stops[2], (t - 0.5) * 2, "srgb");
			column += visibleWidth(character);
			return theme.style(character, { fg: color });
		}).join("");
	};
}
