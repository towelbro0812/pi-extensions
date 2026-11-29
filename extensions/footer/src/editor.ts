import { CustomEditor, type ExtensionContext, type KeybindingsManager, type Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, type EditorTheme, type TUI, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { metalPainter } from "./appearance.ts";
import { orbitPainter, repaintBorder } from "./orbit.ts";
const stripAnsi = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, "");

/** Native editing/keybindings with rounded rails and a theme-accent gradient frame. */
export class ThemedEditor extends CustomEditor {
	private bottomBorder = "";
	private framed = false;
	private animationTimer: ReturnType<typeof setInterval> | undefined;
	private animationStarted = 0;
	private disposed = false;

	constructor(tui: TUI, editorTheme: EditorTheme, keybindings: KeybindingsManager, private getTheme: () => Theme) {
		super(tui, editorTheme, keybindings, { paddingX: 0, embedWorkingStatus: true });
	}

	override setWorkingStatusIndicator(indicator: Parameters<CustomEditor["setWorkingStatusIndicator"]>[0]): void {
		super.setWorkingStatusIndicator(indicator);
		if (indicator && !this.disposed) {
			if (this.animationTimer) return;
			this.animationStarted = Date.now();
			this.animationTimer = setInterval(() => this.tui.requestRender(), 70);
			this.animationTimer.unref?.();
		} else {
			if (this.animationTimer) clearInterval(this.animationTimer);
			this.animationTimer = undefined;
		}
		if (!this.disposed) this.tui.requestRender();
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.setWorkingStatusIndicator(undefined);
	}

	// Pi copies its appearance settings after mounting; our frame supplies its own padding.
	override setPaddingX(_padding: number): void { super.setPaddingX(0); }

	protected override renderBottomBorder(width: number, hiddenLineCount: number): string {
		this.bottomBorder = super.renderBottomBorder(width, hiddenLineCount);
		return this.bottomBorder;
	}

	private roundedBorder(source: string, width: number, top: boolean, paint: (text: string) => string): string {
		// Preserve Pi's embedded spinner/status and scroll hint, including their colors.
		if (top) return `${paint("╭")}${source}${paint("──╮")}`;
		const scroll = stripAnsi(source).match(/[↑↓]\s+\d+\s+more/);
		const label = scroll ? truncateToWidth(`─── ${scroll[0]} `, width - 2, "") : "";
		return paint(`╰${label}${"─".repeat(Math.max(0, width - 2 - visibleWidth(label)))}╯`);
	}

	override render(width: number): string[] {
		// Match Pi's Bash-mode prefix rule; ordinary prompts use our metallic accent.
		const bashMode = this.getText().trimStart().startsWith("!");
		const theme = this.getTheme();
		const paint = bashMode ? theme.getBashModeBorderColor() : metalPainter(theme);
		this.borderColor = paint;
		// Native wrapping needs two content cells for wide graphemes, plus the cursor cell.
		this.framed = width >= 7;
		if (width < 1) return [];
		if (!this.framed) return super.render(Math.max(3, width)).map((line) => truncateToWidth(line, width, ""));
		const inner = width - 4;
		const lines = super.render(inner);
		// Record the actual native bottom border, not the final row (autocomplete follows it).
		const bottom = lines.lastIndexOf(this.bottomBorder);
		const rail = paint("│");
		const orbit = this.animationTimer && !bashMode
			? orbitPainter(theme, (Date.now() - this.animationStarted) / 2600, width, bottom + 1)
			: undefined;
		return lines.map((line, index) => {
			if (index === 0 || index === bottom) {
				const border = this.roundedBorder(line, width, index === 0, paint);
				return orbit ? repaintBorder(border, index, orbit, index === 0) : border;
			}
			const content = truncateToWidth(line, inner, "");
			const fill = " ".repeat(Math.max(0, inner - visibleWidth(content)));
			if (index < bottom) return `${orbit ? orbit("│", 0, index) : rail} ${content}${fill} ${orbit ? orbit("│", width - 1, index) : rail}`;
			return `  ${content}${fill}  `;
		});
	}

	override handleMouse(event: TuiMouseEvent) {
		return super.handleMouse(this.framed ? { ...event, x: event.x - 2, width: event.width - 4 } : event);
	}
}

/** Restore only our factory, without clobbering an editor installed later. */
export function installThemedEditor(ctx: ExtensionContext): () => void {
	const previous = ctx.ui.getEditorComponent();
	let editor: ThemedEditor | undefined;
	const factory = (tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) => {
		editor?.dispose();
		editor = new ThemedEditor(tui, theme, keybindings, () => ctx.ui.theme);
		return editor;
	};
	ctx.ui.setEditorComponent(factory);
	return () => {
		editor?.dispose();
		if (ctx.ui.getEditorComponent() === factory) ctx.ui.setEditorComponent(previous);
	};
}
