import { FooterComponent, SettingsManager, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { ApprovalMode } from "./config.ts";
import { modeBadge } from "./ui.ts";

export function createApprovalFooter(getMode: () => ApprovalMode) {
	let pendingApprovals = 0;
	let redrawFooter: (() => void) | undefined;

	function install(ctx: ExtensionContext): void {
		if (ctx.mode !== "tui") return;
		const settings = SettingsManager.create(ctx.cwd);
		ctx.ui.setFooter((tui, theme, footerData) => {
			// Adapt the public extension context to the fields the native footer reads.
			const sessionManager = ctx.sessionManager;
			const footer = new FooterComponent({
				sessionManager: {
					getCwd: () => sessionManager.getCwd(),
					getSessionName: () => sessionManager.getSessionName(),
					getSessionId: () => sessionManager.getSessionId(),
					getLeafId: () => sessionManager.getLeafId(),
					getEntries: () => sessionManager.getEntries(),
					getEntryCount: () => "getEntryCount" in sessionManager && typeof sessionManager.getEntryCount === "function"
						? sessionManager.getEntryCount()
						: sessionManager.getEntries().length,
				},
				get model() { return ctx.model; },
				get state() { return { model: ctx.model, thinkingLevel: ctx.thinkingLevel }; },
				getContextUsage: () => ctx.getContextUsage(),
				modelRuntime: {
					isUsingSubscription: (provider: string) => {
						const model = ctx.model;
						return model?.provider === provider && ctx.modelRegistry.isUsingOAuth(model) &&
							ctx.modelRegistry.getProvider(provider)?.auth?.oauth?.isSubscription === true;
					},
				},
			} as ConstructorParameters<typeof FooterComponent>[0], footerData);
			footer.setAutoCompactEnabled(settings.getCompactionEnabled());
			const redraw = () => tui.requestRender();
			const unsubscribe = footerData.onBranchChange(redraw);
			redrawFooter = redraw;

			return {
				render(width: number): string[] {
					const badge = modeBadge(theme, getMode(), pendingApprovals > 0);
					const statsWidth = width - visibleWidth(badge) - 1;
					const [path, , ...statuses] = footer.render(width);
					if (statsWidth < 1) return [path, truncateToWidth(badge, width), ...statuses];
					const [, stats = ""] = footer.render(statsWidth);
					const padding = " ".repeat(Math.max(0, width - visibleWidth(stats) - visibleWidth(badge)));
					return [path, `${stats}${padding}${badge}`, ...statuses];
				},
				invalidate: () => footer.invalidate(),
				dispose() {
					unsubscribe();
					footer.dispose();
					if (redrawFooter === redraw) redrawFooter = undefined;
				},
			};
		});
	}

	async function confirm(ctx: ExtensionContext, title: string, message: string): Promise<boolean> {
		pendingApprovals++;
		redrawFooter?.();
		try {
			return await ctx.ui.confirm(title, message, { signal: ctx.signal });
		} finally {
			pendingApprovals--;
			redrawFooter?.();
		}
	}

	return { install, confirm, redraw: () => redrawFooter?.() };
}
