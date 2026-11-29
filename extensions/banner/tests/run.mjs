// node tests/run.mjs [absolute path to the installed pi-coding-agent package]
import assert from "node:assert/strict";
import { resolve, join, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import test from "node:test";

const source = process.argv[2] || process.env.PI_AGENT_PACKAGE;
const host = source ? resolve(source) : dirname(dirname(fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent"))));
const { createJiti } = await import(pathToFileURL(join(host, "node_modules/jiti/lib/jiti.mjs")).href);
const jiti = createJiti(import.meta.url, {
	fsCache: false,
	alias: {
		"@earendil-works/pi-coding-agent": join(host, "dist/index.js"),
		"@earendil-works/pi-tui": join(host, "node_modules/@earendil-works/pi-tui/dist/index.js"),
	},
});
const { initTheme, theme, loadThemeFromPath, setThemeInstance, setTheme } = await import(pathToFileURL(join(host, "dist/modes/interactive/theme/theme.js")).href);
initTheme("dark", false);
const { visibleWidth, colorToHex, mixColors, parseColor } = await jiti.import("@earendil-works/pi-tui");
const { LOGO, LOGO_WIDTH, renderBanner } = await jiti.import("../src/logo.ts");
const { metalPainter } = await jiti.import("../src/appearance.ts");
const { default: extension } = await jiti.import("../src/index.ts");
const { renderHeader } = await jiti.import("../src/frame.ts");
const { VERSION } = await jiti.import("@earendil-works/pi-coding-agent");
const info = { version: VERSION, model: "test/test-model", thinking: "high", cwd: "C:/workspace/towel" };
const expectedHeader = () => renderHeader(100, theme, info);
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
const approved = [
	"▀▀▀█ ▄█▄   ▄█▄      █  ▀▀▀▀  █     ▀█▀▀█▀",
	"   █  ▀     ▀   ▄  █   ▄▄ ▄  █      █  █",
	"   █  █▄   ▄█  ▄▀▄▀          █      █  █ ▄",
	"   ▀   ▀▀▀▀▀  ▀  ▀     ▀▀▀▀  ▀ ▀▀   ▀  ▀▀",
];
const themes = ["gold", "silver"].map((name) => loadThemeFromPath(fileURLToPath(new URL(`../../../themes/towel-${name}.json`, import.meta.url)), "truecolor"));

test("both theme JSON files validate through Pi and preserve approved artwork", () => {
	assert.deepEqual([...LOGO], approved);
	for (const palette of themes) {
		assert.equal(palette.appearance, "dark");
		assert.equal(colorToHex(palette.colors.text), "#bcc3cf");
		assert.equal(colorToHex(palette.colors.mdLink), "#89afe3");
		assert.equal(colorToHex(palette.colors.border), "#b5e2fa");
		assert.equal(colorToHex(palette.colors.warning), "#e6a05a");
		assert.deepEqual(renderBanner(LOGO_WIDTH, palette).map(strip), approved);
	}
	assert.equal(colorToHex(themes[0].colors.accent), "#d8b66a");
	assert.equal(colorToHex(themes[1].colors.accent), "#c1cddd");
	assert.notDeepEqual(renderBanner(100, themes[0]), renderBanner(100, themes[1]));
});

test("every rendered line fits, including narrow and zero widths", () => {
	for (const palette of themes) {
		for (let width = 0; width <= 160; width++) {
			for (const row of renderBanner(width, palette)) assert.ok(visibleWidth(row) <= width);
		}
	}
	assert.deepEqual(renderBanner(0, theme), []);
	assert.deepEqual(renderBanner(LOGO_WIDTH - 1, theme).map(strip), ["towel π"]);
});

test("logo body follows text and only eyes and pi get accent gradients", () => {
	for (const palette of themes) {
		const calls = [];
		const mock = { appearance: palette.appearance, colors: palette.colors,
			fg: (token, text) => { calls.push([text, token]); return text; },
			style: (text, { fg }) => { calls.push([text, colorToHex(fg)]); return text; } };
		renderBanner(100, mock);
		let offset = 0;
		for (let row = 0; row < LOGO.length; row++) {
			for (let col = 0; col < LOGO[row].length; col++) {
				const detail = col >= 34 || (row < 2 && ((col >= 5 && col <= 7) || (col >= 11 && col <= 13)));
				const color = calls[offset++][1];
				if (detail) assert.ok(color.startsWith("#"));
				else assert.equal(color, "text");
			}
		}
	}
});

test("gradients derive from arbitrary accent colors, not theme names", () => {
	for (const appearance of ["dark", "light"]) {
		for (const accent of ["#d8b66a", "#c1cddd", "#38a9cf"]) {
			const colors = [];
			const mock = { appearance, colors: { accent: parseColor(accent) },
				style: (text, { fg }) => { colors.push(colorToHex(fg)); return text; } };
			const paint = metalPainter(mock);
			assert.equal(paint("─────"), "─────");
			assert.ok(new Set(colors).size >= 3);
			const target = mixColors(mock.colors.accent, parseColor(appearance === "dark" ? "#ffffff" : "#000000"), appearance === "dark" ? 0.48 : 0.18, "srgb");
			assert.equal(colors[2], colorToHex(target));
			assert.notEqual(colors[0], colors[2]);
			assert.notEqual(colors[4], colors[2]);
			assert.equal(paint(""), "");
			assert.equal(paint("π"), "π");
		}
	}
});

function setup(mode = "tui", entries = []) {
	const handlers = new Map(), commands = new Map(), notices = [];
	let factory, selected;
	extension({ on: (name, fn) => handlers.set(name, fn), registerCommand: (name, cmd) => commands.set(name, cmd),
		appendEntry: (customType, data) => entries.push({ type: "custom", customType, data }) });
	const ctx = { mode, hasUI: mode === "tui" || mode === "rpc", cwd: info.cwd,
		model: { provider: "test", id: "test-model" }, thinkingLevel: "high",
		sessionManager: { getBranch: () => entries },
		ui: { setHeader: (value) => { factory = value; }, select: async () => selected,
			notify: (text) => notices.push(text) } };
	const start = () => handlers.get("session_start")({}, ctx);
	const run = (args) => commands.get("banner").handler(args, ctx);
	const mount = () => factory({}, theme);
	const render = () => mount().render(100);
	return { start, run, render, mount, entries, notices, handlers, commands, ctx,
		getFactory: () => factory, select: (value) => { selected = value; } };
}

test("startup, on/off, and session restoration", async () => {
	const app = setup(); app.start();
	assert.deepEqual(app.render(), expectedHeader());
	await app.run("off"); assert.equal(app.getFactory(), undefined);
	const resumed = setup("tui", app.entries); resumed.start(); assert.equal(resumed.getFactory(), undefined);
	await app.run("on"); assert.deepEqual(app.render(), expectedHeader());
	const reloaded = setup("tui", app.entries); reloaded.start(); assert.deepEqual(reloaded.render(), app.render());
	app.entries.length = 0; app.handlers.get("session_tree")({}, app.ctx);
	assert.deepEqual(app.render(), expectedHeader());
});

test("legacy palette entries restore enabled state without overriding the theme", () => {
	for (const mode of ["gold", "silver"]) {
		const app = setup("tui", [{ type: "custom", customType: "towel-banner", data: { mode } }]);
		app.start(); assert.deepEqual(app.render(), expectedHeader());
	}
	const app = setup("tui", [{ type: "custom", customType: "towel-banner", data: { mode: "off" } },
		{ type: "custom", customType: "towel-banner", data: { mode: "silver" } }]);
	app.start(); assert.ok(app.getFactory());
});

test("picker cancellation and invalid palette arguments never change theme or state", async () => {
	const app = setup(); app.start(); const factory = app.getFactory();
	await app.run(""); await app.run("invalid"); await app.run("silver");
	assert.equal(app.getFactory(), factory); assert.equal(app.entries.length, 0);
	assert.equal(app.notices.length, 2); assert.ok(app.notices.at(-1).includes("/settings"));
	app.select("off"); await app.run(""); assert.equal(app.getFactory(), undefined);
	assert.deepEqual(app.commands.get("banner").getArgumentCompletions("of"), [{ value: "off", label: "off" }]);
});

test("mounted banner follows theme changes without a new header or palette state", () => {
	try {
		setThemeInstance(themes[0]);
		const app = setup(); app.start(); const component = app.mount();
		const gold = component.render(100);
		setThemeInstance(themes[1]); component.invalidate(); const silver = component.render(100);
		assert.notDeepEqual(gold, silver);
		assert.deepEqual(gold.map(strip), silver.map(strip));
		assert.equal(app.entries.length, 0);
		setTheme("light", false); component.invalidate();
		assert.notDeepEqual(component.render(100), silver);
	} finally { setTheme("dark", false); }
});

test("card fits every width, including wide metadata and terminal controls", () => {
	const metadata = { ...info, cwd: "C:/專案/🧺".repeat(30) + "\n\x1b[31mINJECT", model: "long-provider/model".repeat(20) };
	for (const palette of themes) {
		for (let width = 0; width <= 200; width++) {
			for (const line of renderHeader(width, palette, metadata)) {
				assert.ok(visibleWidth(line) <= width, `width ${width}: ${visibleWidth(line)}`);
				assert.ok(!strip(line).includes("\n"));
				if (width >= 12) assert.equal(visibleWidth(line), width);
			}
		}
	}
});

test("wide card has commands and aligned artwork; small card drops sidebar", () => {
	const lines = renderHeader(100, theme, info).map(strip);
	assert.ok(lines.some((line) => line.includes("Welcome")));
	assert.ok(lines.some((line) => line.includes("/banner")));
	assert.ok(lines.some((line) => line.includes("Stay cozy. Build boldly.")));
	const first = lines.findIndex((line) => line.includes(approved[0]));
	const column = lines[first].indexOf(approved[0]);
	for (let row = 0; row < 4; row++) assert.equal(lines[first + row].slice(column, column + approved[row].length), approved[row]);
	const small = renderHeader(60, theme, info).map(strip);
	assert.ok(!small.some((line) => line.includes("Welcome")));
	assert.ok(small.some((line) => line.includes(approved[0])));
});

test("model and thinking changes refresh header metadata", () => {
	const app = setup(); app.start(); app.ctx.model.id = "new-model";
	app.handlers.get("model_select")({}, app.ctx);
	assert.ok(app.render().map(strip).some((line) => line.includes("new-model")));
	app.ctx.thinkingLevel = "low"; app.handlers.get("thinking_level_select")({}, app.ctx);
	assert.ok(app.render().map(strip).some((line) => line.includes("low effort")));
});

test("non-TUI modes never install a header or persist choices", async () => {
	for (const mode of ["rpc", "print", "json"]) {
		const app = setup(mode); app.start(); await app.run("on");
		assert.equal(app.getFactory(), undefined); assert.equal(app.entries.length, 0);
	}
});
