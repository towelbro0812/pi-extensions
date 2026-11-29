// node tests/run.mjs [absolute path to the installed pi-coding-agent package]
import assert from "node:assert/strict";
import { resolve, join, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import test from "node:test";

const hostSource = process.argv[2] || process.env.PI_AGENT_PACKAGE;
const host = hostSource ? resolve(hostSource) : dirname(dirname(fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent"))));
const { createJiti } = await import(pathToFileURL(join(host, "node_modules/jiti/lib/jiti.mjs")).href);
const jiti = createJiti(import.meta.url, {
	fsCache: false,
	alias: {
		"@earendil-works/pi-coding-agent": join(host, "dist/index.js"),
		"@earendil-works/pi-tui": join(host, "node_modules/@earendil-works/pi-tui/dist/index.js"),
	},
});
const { initTheme, theme, getEditorTheme, loadThemeFromPath, setThemeInstance, setTheme } = await import(pathToFileURL(join(host, "dist/modes/interactive/theme/theme.js")).href);
initTheme("dark", false);
const { fitRow } = await jiti.import("../src/layout.ts");
const { contextSegment, usageSegments, location } = await jiti.import("../src/display.ts");
const { parseGitStatus } = await jiti.import("../src/git.ts");
const { default: extension } = await jiti.import("../src/index.ts");
const { ThemedEditor, installThemedEditor } = await jiti.import("../src/editor.ts");
const { orbitPainter, repaintBorder } = await jiti.import("../src/orbit.ts");
const { KeybindingsManager } = await import(pathToFileURL(join(host, "dist/core/keybindings.js")).href);
const { visibleWidth, CURSOR_MARKER, colorToRgb, parseColor } = await jiti.import("@earendil-works/pi-tui");
const stripAnsi = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");

test("layout compacts and sheds optional fields before approval and model", () => {
	const left = [{ text: "provider", priority: 0 }, { text: "model", priority: 8 }, { text: "[ASK]", priority: 10 }];
	const right = [{ text: "↑ 1234", compact: "↑1k", priority: 2 }];
	assert.equal(stripAnsi(fitRow(left, right, 5)), "[ASK]");
	assert.ok(stripAnsi(fitRow(left, right, 30)).endsWith("↑1k"));
	assert.equal(left[0].text, "provider", "must not mutate inputs");
});

test("ANSI and wide characters fit at every width", () => {
	for (let width = 0; width <= 180; width++) {
		const row = fitRow([{ text: "\x1b[32m狀態🧺".repeat(30), priority: 10 }], [{ text: "$1.234", priority: 1 }], width);
		assert.ok(visibleWidth(row) <= width, `width ${width}`);
	}
});

test("unknown context stays unknown; bar is bounded", () => {
	const ctx = { model: { contextWindow: 100000 }, getContextUsage: () => ({ percent: null, tokens: null }) };
	assert.ok(stripAnsi(contextSegment(ctx, theme).text).includes("?% · ?/100k"));
	ctx.getContextUsage = () => ({ percent: 150, tokens: 150000 });
	assert.ok(stripAnsi(contextSegment(ctx, theme).text).includes("[██████████]"));
	assert.equal(location("C:\\project\\src"), "C:/project/src");
});

test("usage includes assistant, tool, warming, compaction and branch summaries", () => {
	const usage = { input: 10, output: 2, cacheRead: 30, cacheWrite: 0, cost: { total: 0.1 } };
	const entries = [
		{ type: "message", message: { role: "assistant", usage } },
		{ type: "message", message: { role: "toolResult", usage } },
		{ type: "usage", usage }, { type: "compaction", usage }, { type: "branch_summary", usage },
		{ type: "message", message: { role: "user" } },
	];
	const stats = usageSegments({ sessionManager: { getEntries: () => entries } }, theme).map((s) => stripAnsi(s.text));
	assert.deepEqual(stats, [" 200", " 10", " 75.0%", " 0.500"]);
});

test("porcelain parses staged, modified, rename, conflict, untracked and divergence", () => {
	assert.deepEqual(parseGitStatus([
		"# branch.head main", "# branch.ab +3 -2", "1 M. fields file with spaces", "1 .M fields file",
		"2 R. fields renamed", "u UU fields conflict", "? new file",
	].join("\n")), { branch: "main", staged: 2, modified: 1, conflicts: 1, untracked: 1, ahead: 3, behind: 2 });
	assert.equal(parseGitStatus("# branch.head (detached)").branch, "HEAD");
});

function setup(mode = "tui", exec = async () => ({ code: 1, stdout: "" })) {
	const handlers = new Map();
	let factory, editorFactory;
	extension({ on: (event, handler) => handlers.set(event, handler), exec });
	const ctx = {
		mode,
		model: { id: "test-model", provider: "test", contextWindow: 100000, reasoning: true },
		thinkingLevel: "medium",
		sessionManager: {
			getCwd: () => "/project", getSessionName: () => undefined,
			getSessionId: () => "session", getLeafId: () => "leaf", getEntries: () => [],
		},
		getContextUsage: () => ({ tokens: 1000, percent: 1, contextWindow: 100000 }),
		ui: {
			theme,
			setFooter: (value) => { factory = value; },
			getEditorComponent: () => editorFactory,
			setEditorComponent: (value) => { editorFactory = value; },
		},
	};
	handlers.get("session_start")({}, ctx);
	return { getFactory: () => factory, ctx, handlers };
}

function mount(app, statuses = new Map()) {
	let redraws = 0, unsubscribed = false, branchChanged;
	const footer = app.getFactory()({ requestRender: () => redraws++ }, theme, {
		getGitBranch: () => "main", getExtensionStatuses: () => statuses,
		onBranchChange: (callback) => { branchChanged = callback; return () => { unsubscribed = true; }; },
	});
	return { footer, branch: () => branchChanged(), redraws: () => redraws, unsubscribed: () => unsubscribed };
}

test("dashboard renders live model, thinking, context and statuses without timers", () => {
	const app = setup();
	const statuses = new Map([["approval", "\x1b[32m[Auto]\x1b[0m"]]);
	const mounted = mount(app, statuses);
	const { footer } = mounted;
	let rows = footer.render(160).map(stripAnsi);
	assert.equal(rows.length, 2);
	assert.ok(rows[0].includes(" main"));
	assert.ok(footer.render(160)[0].includes(theme.fg("warning", " main")), "branch uses warning rather than link color");
	assert.ok(footer.render(160)[1].includes(theme.fg("mdLink", "test")), "provider keeps link color");
	assert.ok(rows[1].includes("test-model · medium"));
	assert.ok(rows[0].includes("1.0% · 1k/100k"));
	assert.ok(rows[1].includes("[Auto]"));
	assert.ok(footer.render(160)[1].includes("\x1b[32m[Auto]"));
	statuses.set("approval", "[ASK]\n等待\t確認");
	assert.ok(stripAnsi(footer.render(160)[1]).includes("[ASK] 等待 確認"));
	app.ctx.model = { ...app.ctx.model, id: "new-model" };
	app.ctx.thinkingLevel = "high";
	assert.ok(stripAnsi(footer.render(160)[1]).includes("new-model · high"));
	for (const level of ["off", "minimal", "low", "medium", "high", "xhigh", "max"]) {
		app.ctx.thinkingLevel = level;
		assert.ok(footer.render(160)[1].includes(theme.getThinkingBorderColor(level)(level)));
	}
	assert.ok(app.ctx.ui.getEditorComponent(), "themed editor is installed in TUI mode");
	assert.equal(app.handlers.has("agent_start"), false);
	assert.ok(!/working|done|stopped/.test(stripAnsi(footer.render(160)[0])));
	app.handlers.get("agent_settled")({ aborted: false });
	assert.ok(!/working|done|stopped/.test(stripAnsi(footer.render(160)[0])));
	app.handlers.get("agent_settled")({ aborted: true });
	assert.ok(!/working|done|stopped/.test(stripAnsi(footer.render(160)[0])));
	for (let width = 0; width <= 180; width++) {
		const output = footer.render(width);
		assert.equal(output.length, 2);
		for (const row of output) assert.ok(visibleWidth(row) <= width);
	}
	statuses.clear();
	assert.equal(footer.render(160).length, 2);
	mounted.branch();
	assert.ok(mounted.redraws() > 0);
	footer.invalidate(); footer.dispose(); footer.dispose();
	assert.equal(mounted.unsubscribed(), true);
	assert.equal(app.ctx.ui.getEditorComponent(), undefined, "editor restored on disposal");
	app.handlers.get("session_shutdown")();
});

test("async Git result cannot repaint after disposal", async () => {
	let finish, signal;
	const app = setup("tui", (_cmd, _args, options) => { signal = options.signal; return new Promise((r) => { finish = r; }); });
	const mounted = mount(app);
	mounted.footer.dispose();
	assert.equal(signal.aborted, true);
	finish({ code: 0, stdout: "# branch.head stale" });
	await new Promise((r) => setImmediate(r));
	assert.equal(mounted.redraws(), 0);
});

function makeEditor() {
	const tui = { terminal: { rows: 40, columns: 100 }, requestRender() {} };
	return new ThemedEditor(tui, getEditorTheme(), new KeybindingsManager(), () => theme);
}

test("rounded editor keeps theme accent across thinking colors, widths and wide text", () => {
	const editor = makeEditor();
	editor.focused = true;
	editor.setPaddingX(5); // Host appearance copy must not add a second layer of padding.
	assert.equal(editor.getPaddingX(), 0);
	editor.setText("hello 中文 🧺");
	const initial = editor.render(60)[0];
	assert.equal(stripAnsi(initial), `╭${"─".repeat(58)}╮`);
	assert.equal(stripAnsi(editor.render(60).at(-1)), `╰${"─".repeat(58)}╯`);
	for (const level of ["off", "minimal", "low", "medium", "high", "xhigh", "max"]) {
		editor.borderColor = theme.getThinkingBorderColor(level);
		assert.equal(editor.render(60)[0], initial);
	}
	assert.ok(editor.render(60)[1].includes(CURSOR_MARKER), "preserve the IME cursor marker");
	for (let width = 0; width <= 140; width++) {
		for (const row of editor.render(width)) assert.ok(visibleWidth(row) <= width, `width ${width}`);
	}
	assert.equal(editor.getText(), "hello 中文 🧺");
	editor.setText(Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n"));
	assert.ok(stripAnsi(editor.render(60)[0]).includes("↑"), "preserve scroll hint");
});

test("shell prefixes switch the full input frame to Bash mode and restore the accent", (t) => {
	const editor = makeEditor(); t.after(() => editor.dispose());
	const idleTop = editor.render(60)[0];
	const bash = theme.getBashModeBorderColor();
	for (const input of ["!", "!!ls", "  !pwd"]) {
		editor.setText(input);
		const rows = editor.render(60);
		assert.ok(rows[0].startsWith(bash("╭")));
		assert.ok(rows[1].startsWith(bash("│")));
		assert.ok(rows.includes(bash(`╰${"─".repeat(58)}╯`)));
	}
	editor.setWorkingStatusIndicator({ renderInBorder: () => "⠋ Working...", renderSpinnerInBorder: () => "⠋" });
	assert.ok(editor.render(60)[0].startsWith(bash("╭")), "orbit must not cover Bash color");
	editor.setWorkingStatusIndicator(undefined);
	editor.setText("hello!");
	assert.equal(editor.render(60)[0], idleTop);
});

test("existing editor follows gold/silver themes without losing input or embedded status", (t) => {
	const gold = loadThemeFromPath(fileURLToPath(new URL("../../../themes/towel-gold.json", import.meta.url)), "truecolor");
	const silver = loadThemeFromPath(fileURLToPath(new URL("../../../themes/towel-silver.json", import.meta.url)), "truecolor");
	try {
		setThemeInstance(gold);
		const editor = makeEditor(); t.after(() => editor.dispose()); editor.setText("keep 中文 🧺");
		editor.setWorkingStatusIndicator({ renderInBorder: () => theme.fg("success", "Working..."), renderSpinnerInBorder: () => "⠋" });
		const first = editor.render(100);
		setThemeInstance(silver); editor.invalidate(); const second = editor.render(100);
		assert.notDeepEqual(first, second);
		assert.deepEqual(first.map(stripAnsi), second.map(stripAnsi));
		assert.ok(stripAnsi(second[0]).includes("Working..."), "preserve status wording while animating its color");
		assert.equal(editor.getText(), "keep 中文 🧺");
		const colors = new Set(second.at(-1).match(/\x1b\[(?:38;2;\d+;\d+;\d+|38;5;\d+)m/g));
		assert.ok(colors.size > 3, "input frame has a gradient");
		for (const palette of [gold, silver]) {
			setThemeInstance(palette); editor.invalidate();
			for (let width = 0; width <= 140; width++) {
				for (const row of editor.render(width)) assert.ok(visibleWidth(row) <= width, `width ${width}`);
			}
		}
		setTheme("light", false); editor.invalidate();
		assert.ok(editor.render(100).length > 0, "also works with unrelated light themes");
	} finally { setTheme("dark", false); }
});

test("working status is embedded in the top frame without adding a row", (t) => {
	const editor = makeEditor(); t.after(() => editor.dispose());
	assert.equal(editor.embedWorkingStatus, true);
	const idleRows = editor.render(80).length;
	editor.setWorkingStatusIndicator({
		renderInBorder: () => theme.fg("accent", "⠋ Working..."),
		renderSpinnerInBorder: () => "⠋",
	});
	const rows = editor.render(80);
	assert.equal(rows.length, idleRows);
	assert.ok(stripAnsi(rows[0]).startsWith("╭"));
	assert.ok(stripAnsi(rows[0]).includes("Working..."));
	assert.ok(stripAnsi(rows[0]).endsWith("╮"));
	for (let width = 0; width <= 120; width++) {
		for (const row of editor.render(width)) assert.ok(visibleWidth(row) <= width);
	}
	editor.setWorkingStatusIndicator(undefined);
	assert.ok(!stripAnsi(editor.render(80)[0]).includes("Working"));
});

test("orbit highlight follows all four corners clockwise and preserves border labels", () => {
	const mock = { appearance: "dark", colors: theme.colors, style: (_text, { fg }) => JSON.stringify(fg) };
	const peak = orbitPainter(mock, 0, 10, 4)("─", 0, 0);
	for (const [x, y, position] of [[9, 0, 9], [9, 3, 12], [0, 3, 21], [0, 1, 23]]) {
		assert.equal(orbitPainter(mock, position / 24, 10, 4)("─", x, y), peak);
	}
	assert.equal(orbitPainter(mock, 1, 10, 4)("─", 0, 0), peak, "loop is seamless");
	const label = theme.fg("success", "⠋ Working...");
	const border = `╭── ${label} ──╮`;
	const painted = repaintBorder(border, 0, orbitPainter(theme, 0.2, visibleWidth(border), 4));
	assert.equal(stripAnsi(painted), stripAnsi(border));
	assert.ok(painted.includes(label));
	const calls = [];
	const labeled = repaintBorder(border, 0, (text, x, y) => { calls.push({ text, x, y }); return text; }, true);
	assert.equal(stripAnsi(labeled), stripAnsi(border));
	assert.equal(calls.map(({ text }) => text).join(""), stripAnsi(border));
	assert.ok(calls.some(({ text }) => text === "⠋"), "spinner also participates");
	assert.ok(calls.some(({ text }) => text === "W"), "Working label also participates");
	assert.deepEqual(calls.map(({ x }) => x), Array.from({ length: visibleWidth(border) }, (_, i) => i));
});

test("orbit adds highlights without darkening the theme accent", () => {
	for (const appearance of ["dark", "light"]) {
		for (const hex of ["#D8B66A", "#C1CDDD"]) {
			const accent = parseColor(hex), base = colorToRgb(accent);
			const mock = { appearance, colors: { accent }, style: (text, { fg }) => {
				const actual = colorToRgb(fg);
				for (const channel of ["r", "g", "b"]) assert.ok(actual[channel] >= base[channel], `${appearance} ${hex} ${channel}`);
				return text;
			} };
			for (let step = 0; step <= 20; step++) {
				const paint = orbitPainter(mock, step / 20, 80, 4);
				for (let x = 0; x < 80; x++) { paint("─", x, 0); paint("─", x, 3); }
			}
		}
	}
});

test("working animation advances, stops on cancellation, and disposes without changing input", (t) => {
	t.mock.timers.enable({ apis: ["Date", "setInterval"] });
	let redraws = 0;
	const tui = { terminal: { rows: 40, columns: 100 }, requestRender: () => redraws++ };
	const editor = new ThemedEditor(tui, getEditorTheme(), new KeybindingsManager(), () => theme);
	t.after(() => editor.dispose());
	editor.focused = true; editor.setText("Keep 中文 🧺 ─│ untouched");
	const idle = editor.render(80);
	const indicator = { renderInBorder: () => theme.fg("success", "⠋ Working..."), renderSpinnerInBorder: () => "⠋" };
	editor.setWorkingStatusIndicator(indicator);
	const first = editor.render(80);
	t.mock.timers.tick(350); const second = editor.render(80);
	assert.ok(redraws >= 6);
	assert.notDeepEqual(first, second);
	assert.deepEqual(first.map(stripAnsi), second.map(stripAnsi));
	assert.ok(stripAnsi(second[0]).includes(stripAnsi(indicator.renderInBorder())));
	assert.ok(second[1].includes(CURSOR_MARKER));
	assert.equal(editor.getText(), "Keep 中文 🧺 ─│ untouched");
	assert.equal(first.length, idle.length);
	for (let width = 0; width < 140; width++) {
		for (const row of editor.render(width)) assert.ok(visibleWidth(row) <= width);
	}
	editor.setWorkingStatusIndicator(undefined); // Host clears the indicator after Esc or completion.
	assert.deepEqual(editor.render(80), idle);
	const stopped = redraws; t.mock.timers.tick(350); assert.equal(redraws, stopped);
	editor.setWorkingStatusIndicator(indicator); t.mock.timers.tick(140);
	editor.dispose(); editor.dispose(); const disposed = redraws;
	t.mock.timers.tick(350); assert.equal(redraws, disposed);
	editor.setWorkingStatusIndicator(indicator); t.mock.timers.tick(140);
	assert.equal(redraws, disposed, "disposed editors cannot restart the timer");
});

test("editor remount and footer cleanup dispose animation timers", (t) => {
	t.mock.timers.enable({ apis: ["setInterval"] });
	let active, redraws = 0;
	const ctx = { ui: { theme, getEditorComponent: () => active, setEditorComponent: (value) => { active = value; } } };
	const restore = installThemedEditor(ctx);
	const factory = active;
	const tui = { terminal: { rows: 40, columns: 100 }, requestRender: () => redraws++ };
	const first = factory(tui, getEditorTheme(), new KeybindingsManager());
	first.setWorkingStatusIndicator({ renderInBorder: () => "Working...", renderSpinnerInBorder: () => "⠋" });
	t.mock.timers.tick(70);
	const second = factory(tui, getEditorTheme(), new KeybindingsManager());
	const replaced = redraws; t.mock.timers.tick(140); assert.equal(redraws, replaced);
	second.setWorkingStatusIndicator({ renderInBorder: () => "Working...", renderSpinnerInBorder: () => "⠋" });
	t.mock.timers.tick(70); restore(); const cleaned = redraws;
	t.mock.timers.tick(140); assert.equal(redraws, cleaned); assert.equal(active, undefined);
});

test("themed editor keeps native submission, shortcuts, history and undo", () => {
	const editor = makeEditor();
	let submitted, interrupted = false;
	editor.onSubmit = (text) => { submitted = text; };
	editor.onEscape = () => { interrupted = true; };
	editor.handleInput("abc");
	assert.equal(editor.getText(), "abc");
	editor.handleInput("\x1b");
	assert.equal(interrupted, true);
	editor.handleInput("\r");
	assert.equal(submitted, "abc");
	editor.addToHistory("previous prompt");
	editor.setText("");
	editor.handleInput("\x1b[A");
	assert.equal(editor.getText(), "previous prompt");
	editor.setText("before");
	editor.insertTextAtCursor(" after");
	editor.handleInput("\x1f");
	assert.equal(editor.getText(), "before");
});

test("autocomplete stays below the frame and mouse clicks account for its inset", async () => {
	const editor = makeEditor();
	editor.setText("abcdef");
	editor.render(60);
	editor.handleMouse({ type: "click", button: "left", x: 2, y: 1, width: 60 });
	assert.equal(editor.getCursor().col, 0);
	editor.handleMouse({ type: "click", button: "left", x: 5, y: 1, width: 60 });
	assert.equal(editor.getCursor().col, 3);
	editor.setText("");
	editor.setAutocompleteProvider({
		getSuggestions: () => ({ items: [{ value: "/hello", label: "hello-command" }], prefix: "/h" }),
		applyCompletion: () => ({ lines: ["/hello"], cursorLine: 0, cursorCol: 6 }),
	});
	editor.handleInput("/h");
	await new Promise((resolve) => setTimeout(resolve, 100));
	const rows = editor.render(60).map(stripAnsi);
	const bottom = rows.findIndex((row) => row.startsWith("╰"));
	const completion = rows.findIndex((row) => row.includes("hello-command"));
	assert.ok(completion > bottom, "autocomplete must not be framed as editor text");
	assert.ok(rows[completion].startsWith("  "));
	editor.handleInput("\t");
	assert.equal(editor.getText(), "/hello");
});

test("editor restore respects a later owner's factory", () => {
	const previous = () => {};
	let active = previous;
	const ctx = { ui: { getEditorComponent: () => active, setEditorComponent: (factory) => { active = factory; } } };
	const restore = installThemedEditor(ctx);
	assert.notEqual(active, previous);
	restore();
	assert.equal(active, previous);
	const restoreAgain = installThemedEditor(ctx);
	const later = () => {};
	active = later;
	restoreAgain();
	assert.equal(active, later);
});

test("headless modes neither take over footer nor run git", () => {
	for (const mode of ["rpc", "json", "print"]) {
		assert.equal(setup(mode, () => assert.fail("must not execute git")).getFactory(), undefined);
	}
});
