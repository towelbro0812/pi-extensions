import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Input, SettingsList, truncateToWidth, type SettingItem } from "@earendil-works/pi-tui";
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
			{ id: "save", label: "Save & apply", currentValue: "Enter", values: ["Enter"], description: "Save mode and threshold, then apply the mode to this session. Esc discards all unsaved changes." },
		];
		const list = new SettingsList(items, items.length, {
			label: (text, selected) => selected ? theme.bold(theme.fg("accent", text)) : theme.fg("text", text),
			value: (text, selected) => settingValue(theme, text, selected),
			description: (text) => theme.fg("muted", text),
			cursor: "› ",
			hint: (text) => theme.fg("dim", text),
		}, (id, value) => {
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
			} else if (id === "save") done(id);
		}, () => done(undefined));
		const closeInput = () => {
			editingThreshold = false;
			input.focused = false;
			inputError = undefined;
			list.updateValue("threshold", String(draft.riskThreshold));
		};
		const submitThreshold = (value: string) => {
			try { draft.riskThreshold = parseThresholdInput(value); closeInput(); }
			catch { inputError = "Enter a number from 0 to 100."; }
		};
		return {
			capturesViewportInput: list.capturesViewportInput,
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
				footer.push(theme.fg("dim", editingThreshold ? "Enter apply · Esc back" : "Enter edit / save · Esc cancel"));
				const body = editingThreshold ? [
					...input.render(contentWidth),
					inputError ? theme.fg("error", inputError) : theme.fg("muted", "0–100 · Decimals accepted"),
					"",
					theme.fg("muted", "Below threshold: allow · At or above: ask"),
				] : [...list.render(contentWidth)];
				const budget = Math.max(1, height - header.length - footer.length - 2);
				const selected = editingThreshold ? 0 : Math.max(0, body.findIndex((line) => line.startsWith("› ")));
				const start = Math.max(0, selected - budget + 1);
				return popupFrame(theme, [...header, ...body.slice(start, start + budget), ...footer], width);
			},
			invalidate() { list.invalidate(); input.invalidate(); },
			handleInput(data: string) {
				if (editingThreshold) input.handleInput(data);
				else list.handleInput(data);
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
