import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

export interface Segment { text: string; compact?: string; priority: number }

/** Compact, then shed low-priority fields; never wrap into additional rows. */
export function fitRow(left: Segment[], right: Segment[], width: number): string {
	if (width < 1) return "";
	const parts = [...left, ...right].map((part) => ({ ...part }));
	const join = (items: Segment[]) => items.filter((part) => part.text).map((part) => `${part.text}\x1b[0m`).join(" · ");
	const size = () => visibleWidth(join(parts.slice(0, left.length))) + visibleWidth(join(parts.slice(left.length))) + 1;
	const order = parts.map((_, index) => index).sort((a, b) => parts[a].priority - parts[b].priority);
	for (const index of order) {
		if (size() <= width) break;
		if (parts[index].compact !== undefined) parts[index].text = parts[index].compact!;
	}
	for (const index of order) {
		if (size() <= width || parts.filter((part) => part.text).length <= 1) break;
		parts[index].text = "";
	}
	const l = join(parts.slice(0, left.length));
	const r = join(parts.slice(left.length));
	if (!r) return truncateToWidth(l, width);
	if (!l) return " ".repeat(Math.max(0, width - visibleWidth(r))) + truncateToWidth(r, width);
	return truncateToWidth(l + " ".repeat(Math.max(1, width - visibleWidth(l) - visibleWidth(r))) + r, width);
}
