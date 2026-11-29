import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

export type ApprovalMode = "yolo" | "auto" | "ask";
export type SettingsScope = "global" | "project";
export interface ApprovalSettings {
	mode: ApprovalMode;
	riskThreshold: number;
}
export const DEFAULT_RISK_THRESHOLD = 70;
const CONFIG_FILE = "approval-mode.json";
const GLOBAL_CONFIG = join(dirname(getAgentDir()), CONFIG_FILE);

type Config = Record<string, unknown>;

export function getConfigPaths(cwd: string): Record<SettingsScope, string> {
	return {
		global: GLOBAL_CONFIG,
		project: basename(cwd) === ".pi" ? join(cwd, CONFIG_FILE) : join(cwd, ".pi", CONFIG_FILE),
	};
}

export function validateRiskThreshold(value: unknown): number {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
		throw new Error("riskThreshold must be a number from 0 to 100.");
	}
	return value;
}

export function normalizeMode(value: unknown): ApprovalMode | undefined {
	if (typeof value !== "string") return undefined;
	const mode = value.trim().toLowerCase();
	if (["ask", "a", "all", "all-approve", "approve-all", "always", "manual", "strict"].includes(mode)) return "ask";
	if (["auto", "rules", "r", "llm", "auto-approve", "smart", "delegate", "policy", "guard", "guided"].includes(mode)) return "auto";
	if (["yolo", "full", "f", "full-access", "off", "none", "disable", "disable-gate", "fullaccess", "open", "free"].includes(mode)) return "yolo";
	return undefined;
}

async function readConfig(path: string): Promise<Config> {
	try {
		const parsed: unknown = JSON.parse(await readFile(path, "utf-8"));
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`Config must be a JSON object: ${path}`);
		const config = parsed as Config;
		for (const key of ["mode", "defaultMode", "approvalMode"]) {
			if (config[key] !== undefined && !normalizeMode(config[key])) throw new Error(`Invalid mode setting: ${key}`);
		}
		return config;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
		throw error;
	}
}

async function writeConfig(path: string, config: Config): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, `${JSON.stringify({ ...config, updatedAt: new Date().toISOString() }, null, 2)}\n`, "utf-8");
}

async function loadConfigs(cwd: string): Promise<{ project: Config; global: Config }> {
	if (!existsSync(GLOBAL_CONFIG)) {
		await writeConfig(GLOBAL_CONFIG, {
			defaultMode: "auto",
			riskThreshold: DEFAULT_RISK_THRESHOLD,
			description: "Approval modes: YOLO / Auto / ASK",
		});
	}
	return { project: await readConfig(getConfigPaths(cwd).project), global: await readConfig(GLOBAL_CONFIG) };
}

export async function loadMode(cwd: string, flag: unknown): Promise<ApprovalMode> {
	if (flag !== undefined && !normalizeMode(flag)) throw new Error("Invalid --approval-mode argument.");
	const { project, global } = await loadConfigs(cwd);
	return normalizeMode(flag) ?? normalizeMode(project.mode) ?? normalizeMode(project.approvalMode) ??
		normalizeMode(project.defaultMode) ?? normalizeMode(global.mode) ?? normalizeMode(global.approvalMode) ??
		normalizeMode(global.defaultMode) ?? "auto";
}

export async function loadRiskThreshold(cwd: string): Promise<number> {
	const { project, global } = await loadConfigs(cwd);
	return validateRiskThreshold(project.riskThreshold ?? global.riskThreshold ?? DEFAULT_RISK_THRESHOLD);
}

export function mergeSettings(config: Config, settings: ApprovalSettings): Config {
	if (!normalizeMode(settings.mode)) throw new Error("Invalid approval mode.");
	return { ...config, mode: normalizeMode(settings.mode), riskThreshold: validateRiskThreshold(settings.riskThreshold) };
}

export async function persistSettings(cwd: string, scope: SettingsScope, settings: ApprovalSettings): Promise<void> {
	const path = getConfigPaths(cwd)[scope];
	await writeConfig(path, mergeSettings(await readConfig(path), settings));
}

export async function persistMode(mode: ApprovalMode): Promise<void> {
	// Preserve unknown/legacy settings instead of silently discarding them.
	await writeConfig(GLOBAL_CONFIG, { ...await readConfig(GLOBAL_CONFIG), mode });
}
