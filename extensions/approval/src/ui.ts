import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import type { ApprovalMode } from "./config.ts";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

type ApprovalTheme = Pick<Theme, "fg" | "bold">;

export const MODE_LABELS: Record<ApprovalMode, string> = { yolo: "YOLO", auto: "Auto", ask: "ASK" };
export const MODE_COLORS: Record<ApprovalMode, ThemeColor> = { yolo: "warning", auto: "success", ask: "accent" };

export function modeBadge(theme: ApprovalTheme, mode: ApprovalMode, pending = false): string {
	const badge = theme.fg(pending ? "warning" : MODE_COLORS[mode], `[${MODE_LABELS[mode]}]`);
	return pending ? theme.bold(badge) : badge;
}

export function settingValue(theme: ApprovalTheme, value: string, selected: boolean): string {
	const mode = (Object.keys(MODE_LABELS) as ApprovalMode[]).find((key) => MODE_LABELS[key] === value);
	const color = mode ? MODE_COLORS[mode] : value === "Off (locked)" ? "dim" : selected ? "accent" : "muted";
	return theme.fg(color, value);
}

export function popupFrame(theme: ApprovalTheme, lines: string[], width: number, borderColor: ThemeColor = "border"): string[] {
	if (width < 4) return lines.map((line) => truncateToWidth(line, width));
	const contentWidth = width - 4;
	const border = (text: string) => theme.fg(borderColor, text);
	return [
		border(`╭${"─".repeat(width - 2)}╮`),
		...lines.map((line) => {
			const text = truncateToWidth(line, contentWidth);
			const padding = " ".repeat(Math.max(0, contentWidth - visibleWidth(text)));
			return `${border("│")} ${text}${padding} ${border("│")}`;
		}),
		border(`╰${"─".repeat(width - 2)}╯`),
	];
}
