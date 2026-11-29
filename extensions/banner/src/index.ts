import { VERSION, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { renderHeader } from "./frame.ts";

type Mode = "on" | "off";
const ENTRY = "towel-banner";
const modes: Mode[] = ["on", "off"];
const isMode = (value: unknown): value is Mode => modes.includes(value as Mode);

export default function banner(pi: ExtensionAPI) {
	let mode: Mode = "on";

	function apply(ctx: ExtensionContext) {
		if (ctx.mode !== "tui") return;
		if (mode === "off") {
			ctx.ui.setHeader(undefined);
			return;
		}
		ctx.ui.setHeader((_tui, theme) => ({
			render: (width) => renderHeader(width, theme, {
				version: VERSION,
				model: ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined,
				thinking: ctx.thinkingLevel,
				cwd: ctx.cwd,
			}),
			invalidate() {}, // Stateless: colors are rebuilt from the injected theme each render.
		}));
	}

	function restore(ctx: ExtensionContext) {
		mode = "on";
		for (const entry of ctx.sessionManager.getBranch()) {
			if (entry.type !== "custom" || entry.customType !== ENTRY) continue;
			const saved = (entry.data as { mode?: unknown } | undefined)?.mode;
			if (isMode(saved)) mode = saved;
			// Old palette choices meant enabled; the active theme now owns all colors.
			else if (saved === "gold" || saved === "silver") mode = "on";
		}
		apply(ctx);
	}

	pi.on("session_start", (_event, ctx) => restore(ctx));
	pi.on("session_tree", (_event, ctx) => restore(ctx));
	pi.on("model_select", (_event, ctx) => apply(ctx));
	pi.on("thinking_level_select", (_event, ctx) => apply(ctx));
	pi.registerCommand("banner", {
		description: "Towel banner: on or off; colors follow the active theme",
		getArgumentCompletions: (prefix) => {
			const matches = modes.filter((value) => value.startsWith(prefix));
			return matches.length ? matches.map((value) => ({ value, label: value })) : null;
		},
		handler: async (args, ctx) => {
			if (ctx.mode !== "tui") {
				if (ctx.hasUI) ctx.ui.notify("Banner requires interactive TUI mode.", "warning");
				return;
			}
			const choice = args.trim() || await ctx.ui.select("Towel banner", modes);
			if (choice === undefined) return;
			if (!isMode(choice)) {
				ctx.ui.notify("Usage: /banner on|off. Choose towel-gold or towel-silver in /settings → Theme.", "warning");
				return;
			}
			mode = choice;
			pi.appendEntry(ENTRY, { mode });
			apply(ctx);
		},
	});
}
