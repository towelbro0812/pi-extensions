import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { fuzzyFilter, getKeybindings, getSelectPageIndex, Input, matchesKey, truncateToWidth, wrapTextWithAnsi, type SettingItem } from "@earendil-works/pi-tui";
import {
	DEFAULT_RISK_THRESHOLD, getConfigPaths, loadRiskThreshold, normalizeMode, persistSettings, validateRiskThreshold,
	type ApprovalMode, type ApprovalSettings, type SettingsScope,
} from "./config.ts";
import { MODE_LABELS, modeBadge, popupFrame, settingValue } from "./ui.ts";

interface SettingsDraft extends ApprovalSettings {
	scope: SettingsScope;
}
type SettingsAction = "mode" | "threshold" | "scope" | "save";

export interface SettingsDependencies {
	loadThreshold?: typeof loadRiskThreshold;
	persist?: typeof persistSettings;
}

export function parseThresholdInput(input: string): number {
	if (!input.trim()) throw new Error("Enter a number.");
	return validateRiskThreshold(Number(input));
}

async function chooseAction(ctx: ExtensionContext, draft: SettingsDraft): Promise<SettingsAction | undefined> {
	const paths = getConfigPaths(ctx.cwd);
	const model = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : "No model selected";
	if (ctx.mode !== "tui") {
		const choices = [
			`Mode: ${MODE_LABELS[draft.mode]}`,
			`Risk threshold: ${draft.riskThreshold}`,
			`Save scope: ${draft.scope === "global" ? "Global" : "Project"}`,
			"Save & apply",
		];
		const selected = await ctx.ui.select(`Approval settings · Thinking off\nModel: ${model}\n${paths[draft.scope]}`, choices);
		const index = selected ? choices.indexOf(selected) : -1;
		return (["mode", "threshold", "scope", "save"] as const)[index];
	}

	return ctx.ui.custom<SettingsAction | undefined>((tui, theme, _keybindings, done) => {
		let focused = false;
		let editingThreshold = false;
		let inputError: string | undefined;
		let input = new Input({ prompt: "› " });
		const items: SettingItem[] = [
			{
				id: "mode", label: "Approval mode", currentValue: MODE_LABELS[draft.mode], values: ["YOLO", "Auto", "ASK"],
				description: "YOLO runs everything. Auto uses local rules and reviews uncertain calls. ASK confirms every call.",
			},
			{
				id: "threshold", label: "Risk threshold", currentValue: String(draft.riskThreshold), values: ["Edit..."],
				description: "Model review only: below this score allows; at or above asks. Range 0–100, decimals accepted. Dangerous-rule matches always ask.",
			},
			{
				id: "scope", label: "Save scope", currentValue: draft.scope === "global" ? "Global" : "Project", values: ["Global", "Project"],
				description: "Save to the selected file, preserving other fields. Project thresholds override global values. Startup mode still follows CLI > project > global.",
			},
			{ id: "thinking", label: "Review thinking", currentValue: "Off (locked)", description: "Always off for review requests. Your main conversation's thinking level is unchanged." },
			{ id: "model", label: "Review model", currentValue: model, description: "Follows your current model. Use Pi's /model command to change it. Only the latest two user turns are reviewed." },
		];
		// Keep the draft local until Enter saves; filtering never changes values.
		let query = "";
		let selectedIndex = 0;
		let filtered = items;
		const keybindings = typeof _keybindings.matches === "function" ? _keybindings : getKeybindings();
		const changeValue = (id: string, value: string) => {
			if (id === "mode") draft.mode = normalizeMode(value)!;
			else if (id === "scope") draft.scope = value === "Global" ? "global" : "project";
			else if (id === "threshold") {
				editingThreshold = true;
				inputError = undefined;
				input = new Input({ prompt: "› " });
				input.onSubmit = submitThreshold;
				input.onEscape = closeInput;
				// setValue preserves the old cursor position. Insert via the public
				// input API so the cursor starts at the end of the prefilled value.
				input.handleInput(String(draft.riskThreshold));
				input.focused = focused;
			}
		};
		const updateFilter = (value: string) => {
			query = value;
			filtered = query ? fuzzyFilter(items, query, (item) => `${item.label} ${item.description ?? ""}`) : items;
			selectedIndex = 0;
		};
		const closeInput = () => {
			editingThreshold = false;
			input.focused = false;
			inputError = undefined;
			items.find((item) => item.id === "threshold")!.currentValue = String(draft.riskThreshold);
		};
		const submitThreshold = (value: string) => {
			try { draft.riskThreshold = parseThresholdInput(value); closeInput(); }
			catch { inputError = "Enter a number from 0 to 100."; }
		};
		return {
			capturesViewportInput: true,
			get focused() { return focused; },
			set focused(value: boolean) { focused = value; input.focused = value && editingThreshold; },
			render(width: number) {
				const height = Math.max(1, (tui.terminal?.rows ?? 24) - 2);
				if (width < 12 || height < 5) {
					return [truncateToWidth(theme.fg("warning", "Resize terminal · Esc to close"), width)];
				}
				const contentWidth = width - 4;
				const header = [editingThreshold ? theme.bold(theme.fg("accent", "RISK THRESHOLD"))
					: `${theme.bold(theme.fg("accent", "APPROVAL"))}  ${modeBadge(theme, draft.mode)}`];
				if (height >= 14 && !editingThreshold) header.push(theme.fg("dim", "Local rules · Focused review · Thinking off"));
				const footer: string[] = [];
				if (height >= 14 && !editingThreshold) footer.push(theme.fg("dim", `Save to: ${paths[draft.scope]}`));
				footer.push(theme.fg("dim", editingThreshold ? "Enter apply · Esc back" : "↑↓ move · ←→/Space change · type filter · Enter save · Esc cancel"));
				const body = editingThreshold ? [
					...input.render(contentWidth),
					inputError ? theme.fg("error", inputError) : theme.fg("muted", "0–100 · Decimals accepted"),
					"",
					theme.fg("muted", "Below threshold: allow · At or above: ask"),
				] : [
					...(query ? [theme.fg("dim", `Filter: ${query}`), ""] : []),
					...filtered.map((item, index) => {
						const selected = index === selectedIndex;
						const label = item.label.padEnd(16);
						return `${selected ? "› " : "  "}${selected ? theme.bold(theme.fg("accent", label)) : theme.fg("text", label)}  ${settingValue(theme, item.currentValue, selected)}`;
					}),
					...(filtered.length ? ["", ...wrapTextWithAnsi(theme.fg("muted", filtered[selectedIndex].description ?? ""), contentWidth)]
						: [theme.fg("muted", "No matching settings — Backspace to clear filter")]),
				];
				const budget = Math.max(1, height - header.length - footer.length - 2);
				const selected = editingThreshold ? 0 : selectedIndex + (query ? 2 : 0);
				const start = Math.max(0, selected - budget + 1);
				return popupFrame(theme, [...header, ...body.slice(start, start + budget), ...footer], width);
			},
			invalidate() { input.invalidate(); },
			handleInput(data: string) {
				if (editingThreshold) input.handleInput(data);
				else if (keybindings.matches(data, "tui.select.cancel") || matchesKey(data, "ctrl+c")) done(undefined);
				else if (keybindings.matches(data, "tui.select.confirm") || matchesKey(data, "ctrl+s")) done("save");
				else {
					const page = getSelectPageIndex(keybindings, data, selectedIndex, filtered.length, items.length);
					if (keybindings.matches(data, "tui.select.up")) selectedIndex = (selectedIndex + filtered.length - 1) % Math.max(1, filtered.length);
					else if (keybindings.matches(data, "tui.select.down")) selectedIndex = (selectedIndex + 1) % Math.max(1, filtered.length);
					else if (page !== undefined) selectedIndex = page;
					else if (matchesKey(data, "left") || matchesKey(data, "right") || data === " ") {
						const item = filtered[selectedIndex];
						if (item?.values?.length) {
							const delta = matchesKey(data, "left") ? -1 : 1;
							const index = item.values.indexOf(item.currentValue);
							const value = item.values[(index + delta + item.values.length) % item.values.length];
							if (item.id !== "threshold") item.currentValue = value;
							changeValue(item.id, value);
						}
					} else if (matchesKey(data, "backspace")) updateFilter([...query].slice(0, -1).join(""));
					else if (data && !/[\x00-\x1f\x7f]/.test(data)) updateFilter(query + data);
				}
				tui.requestRender();
			},
		};
	}, {
		overlay: true,
		overlayOptions: { anchor: "center", width: 76, maxHeight: "100%", margin: 1 },
		blocked: { kind: "question", message: "Approval settings" },
	});
}

export async function openApprovalSettings(
	ctx: ExtensionContext,
	currentMode: ApprovalMode,
	dependencies: SettingsDependencies = {},
): Promise<ApprovalMode | undefined> {
	if (!ctx.hasUI) {
		ctx.ui.notify("Settings require an interactive UI. Use /approval yolo|auto|ask or edit approval-mode.json.", "info");
		return;
	}
	const loadThreshold = dependencies.loadThreshold ?? loadRiskThreshold;
	let riskThreshold = DEFAULT_RISK_THRESHOLD;
	try {
		riskThreshold = await loadThreshold(ctx.cwd);
	} catch {
		ctx.ui.notify("Could not read a valid threshold. Showing 70 as a draft; nothing has been saved.", "warning");
	}
	const draft: SettingsDraft = { mode: currentMode, riskThreshold, scope: "global" };
	while (true) {
		const action = await chooseAction(ctx, draft);
		if (!action) return;
		if (action === "mode") {
			const pick = await ctx.ui.select("Approval mode", ["YOLO", "Auto", "ASK"]);
			if (pick) draft.mode = normalizeMode(pick) ?? draft.mode;
		} else if (action === "scope") {
			const pick = await ctx.ui.select("Save scope", ["Global", "Project"]);
			if (pick) draft.scope = pick === "Global" ? "global" : "project";
		} else if (action === "threshold") {
			while (true) {
				const input = await ctx.ui.input("Risk threshold (0–100)", String(draft.riskThreshold));
				if (input === undefined) break;
				try { draft.riskThreshold = parseThresholdInput(input); break; }
				catch { ctx.ui.notify("Enter a number from 0 to 100. The value cannot be blank.", "error"); }
			}
		} else if (action === "save") {
			try {
				await (dependencies.persist ?? persistSettings)(ctx.cwd, draft.scope, { mode: draft.mode, riskThreshold: draft.riskThreshold });
			} catch {
				ctx.ui.notify("Save failed. Nothing was applied. Check the config format and file permissions.", "error");
				continue;
			}
			ctx.ui.notify(`Saved to ${draft.scope} settings · ${MODE_LABELS[draft.mode]} applied.`, "info");
			try {
				const effective = await loadThreshold(ctx.cwd);
				if (effective !== draft.riskThreshold) ctx.ui.notify(`Active threshold: ${effective}. Project settings override the global value.`, "warning");
			} catch { ctx.ui.notify("The active threshold is still invalid. Uncertain Auto calls will require confirmation.", "warning"); }
			return draft.mode;
		}
	}
}
