import type { ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { hasRecognizableSecret } from "./review-secrets.ts";

export type QuickDecision = { action: "allow" | "confirm" | "review"; reason: string };

const DELETE_COMMANDS = /^(?:rm|rmdir|unlink|shred|del|erase|rd|Remove-Item|Clear-Content)$/i;
const DELETION_REASON = "This operation can delete, empty, or discard data.";
const SECRET_REASON = "This operation references a recognized secret or credential path.";
const APPROVAL_SETTINGS = /(?:^|[\\/])approval-mode\.json$/i;

// Recognize straightforward invocations without treating command names inside
// arguments as executables. This is not a shell parser: scripts, expansion,
// aliases, and other indirect effects still need contextual review.
function* shellSegments(command: string): Generator<string[]> {
	const tokens = /(?:"(?:\\.|[^"\\])*"|'[^']*'|\\[^\r\n]|[^\s"'\\;&|()<>])+|>>|[;&|()<>\n]/g;
	let words: string[] = [];
	let inComment = false;
	for (const [token] of command.matchAll(tokens)) {
		if (token.startsWith("#")) inComment = true;
		if (inComment && token !== "\n") continue;
		inComment = false;
		if (/^[;&|()\n]$/.test(token)) {
			yield words;
			words = [];
		} else {
			words.push(token.replace(/^"([^"]*)"$|^'([^']*)'$/, "$1$2"));
		}
	}
	yield words;
}

function deletesData(words: string[]): boolean {
	let start = 0;
	while (/^(?:sudo|doas|command|exec|env)$|^\w+=/i.test(words[start] ?? "")) start++;
	const command = (words[start] ?? "").split(/[\\/]/).at(-1)?.replace(/\.exe$/i, "") ?? "";
	const args = words.slice(start + 1);
	if (DELETE_COMMANDS.test(command)) {
		const separator = args.indexOf("--");
		const options = separator === -1 ? args : args.slice(0, separator);
		return !options.some((arg) => arg === "--help" || arg === "--version" || arg === "/?") &&
			(options.some((arg) => !/^--?\w/.test(arg)) || (separator !== -1 && separator < args.length - 1));
	}
	if (words[0] === ">" || (command === ":" && args[0] === ">") || (command === "cat" && args[0] === "/dev/null" && args[1] === ">")) {
		return words.indexOf(">") < words.length - 1;
	}
	if (command === "truncate") return args.length > 0 && !args.includes("--help") && !args.includes("--version");
	if (command === "find") return args.some((arg, i) => arg === "-delete" &&
		!/^(?:-i?(?:name|path|wholename|regex)|-lname)$/.test(args[i - 1] ?? ""));
	if (command === "git") {
		let i = 0;
		while (args[i] === "-C" || args[i] === "-c") i += 2;
		const operands = args.slice(i + 1);
		const separator = operands.indexOf("--");
		const flags = separator === -1 ? operands : operands.slice(0, separator);
		if (args[i] === "reset") return flags.includes("--hard");
		if (args[i] === "rm") {
			return (flags.some((arg) => !arg.startsWith("-")) || (separator !== -1 && separator < operands.length - 1)) &&
				!flags.some((arg) => ["--cached", "--dry-run", "-n"].includes(arg));
		}
		if (args[i] === "clean") {
			const has = (name: string, short: string) => flags.some((arg) => arg === name || (/^-[a-z]+$/.test(arg) && arg.includes(short)));
			return !has("--dry-run", "n") && !has("--interactive", "i") && has("--force", "f");
		}
	}
	return false;
}

function sensitivePath(path: string): boolean {
	const normalized = path.replace(/\\/g, "/");
	return /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.ssh|\.aws|\.azure|\.kube|\.gnupg|\.npmrc|\.netrc|\.pypirc|\.git-credentials|credentials(?:\.[^/]*)?|auth\.json|id_rsa(?:\.[^/]*)?|id_ed25519(?:\.[^/]*)?)(?:\/|$)/i.test(normalized)
		|| /\.(?:pem|key|p12|pfx)$/i.test(normalized);
}

function inside(root: string, path: string): boolean {
	const rel = relative(root, path);
	return !isAbsolute(rel) && rel !== ".." && !rel.startsWith("../") && !rel.startsWith("..\\");
}

export async function quickAssessToolCall(
	event: ToolCallEvent,
	cwd: string,
	canonicalize: (path: string) => Promise<string> = realpath,
): Promise<QuickDecision> {
	const input = event.input as Record<string, unknown>;
	const path = typeof input.path === "string" ? input.path.replace(/^@/, "") : undefined;
	const writes = event.toolName === "write" || event.toolName === "edit";
	if ((path && sensitivePath(path)) || hasRecognizableSecret(input)) return { action: "confirm", reason: SECRET_REASON };
	if (writes && path) {
		const target = await canonicalize(resolve(cwd, path)).catch(() => undefined);
		if (target && sensitivePath(target)) return { action: "confirm", reason: SECRET_REASON };
		if (APPROVAL_SETTINGS.test(path) || (target && APPROVAL_SETTINGS.test(target))) {
			return { action: "confirm", reason: "This operation modifies Approval settings." };
		}
		if (target && event.toolName === "write" && input.content === "") return { action: "confirm", reason: DELETION_REASON };
	}

	if (event.toolName === "bash" || event.toolName === "powershell") {
		const command = typeof input.command === "string" ? input.command : "";
		for (const words of shellSegments(command)) {
			if (deletesData(words)) return { action: "confirm", reason: DELETION_REASON };
			const paths = words.map((word) => word.replace(/^.*?=/, "").replace(/^@/, ""));
			if (paths.some(sensitivePath)) return { action: "confirm", reason: SECRET_REASON };
			if (paths.some((word) => APPROVAL_SETTINGS.test(word)) &&
				!(/^(?:cat|Get-Content)$/i.test(words[0] ?? "") && !words.includes(">") && !words.includes(">>"))) {
				// Do not guess whether a generic shell invocation changes the policy.
				return { action: "confirm", reason: "This shell operation references Approval settings." };
			}
		}
		// No substitutions, pipes, redirections, chaining, quoting, scripts, or git
		// commands on this allowlist. Shell-specific/compound syntax needs review.
		if (event.toolName === "bash" && /^(?:pwd(?: -[LP])?|whoami|uname(?: -[amnrsv])?|ls(?: -[alh]+)?|echo [a-zA-Z0-9 .,_:+/=-]+)$/.test(command.trim())) {
			return { action: "allow", reason: "A simple information query or literal text output." };
		}
		return { action: "review", reason: "This command is not on the conservative allowlist." };
	}

	// Only scoped built-in reads/listings take the fast path. grep/find can scan
	// credentials, while edits, writes, and custom tools always need model review.
	if (event.toolName === "read" || event.toolName === "ls") {
		if (event.toolName === "read" && !path) return { action: "review", reason: "No explicit read path was provided." };
		const target = resolve(cwd, path || ".");
		try {
			const [root, actual] = await Promise.all([canonicalize(cwd), canonicalize(target)]);
			if (sensitivePath(actual)) return { action: "confirm", reason: SECRET_REASON };
			if (inside(resolve(cwd), target) && inside(root, actual)) return { action: "allow", reason: "A non-sensitive read-only operation inside the current project." };
		} catch { /* Missing/unresolvable paths do not qualify for automatic allow. */ }
	}
	return { action: "review", reason: "The operation needs contextual model review." };
}
