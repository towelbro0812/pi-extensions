import type { ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";

export type QuickDecision = { action: "allow" | "confirm" | "review"; reason: string };

// Intentionally conservative: matches inside quoted strings can also ask. This is
// a fast triage, not a shell parser. Unknown syntax never receives an allow.
const DANGEROUS_COMMANDS: Array<[RegExp, string]> = [
	[/\b(?:rm|rmdir|unlink|shred|truncate|del|erase|Remove-Item|Clear-Content)\b|\bfind\b[^\n]*\s-delete\b/i, "This command may delete or empty data."],
	[/\b(?:sudo|su|doas|runas)\b|\bStart-Process\b[^\n]*-Verb\s+RunAs\b/i, "This operation may elevate privileges."],
	[/\b(?:mkfs(?:\.[\w-]+)?|dd|diskpart|fdisk|wipefs|format|Format-Volume|Clear-Disk|Initialize-Disk)\b/i, "This command may destroy disk or device data."],
	[/\b(?:shutdown|reboot|halt|poweroff|Stop-Computer|Restart-Computer)\b/i, "This command may shut down or restart the system."],
	[/\b(?:chmod|chown|chgrp|icacls|Set-Acl)\b/i, "This operation changes permissions or ownership."],
	[/\bgit\b[^\n]*\b(?:reset|clean|restore|rebase|revert|push)\b|\bgit\b[^\n]*\bbranch\s+[^\n]*-D\b|\bgit\b[^\n]*\bcheckout\s+[^\n]*(?:--force\b|-f\b|--\s)/i, "This Git operation may publish, rewrite history, or discard changes."],
	[/\b(?:npm|pnpm|yarn|cargo)\b[^\n]*\bpublish\b|\bdotnet\s+nuget\s+push\b/i, "This command may publish a package."],
	[/\b(?:printenv|env)\b|\b(?:Get-ChildItem|gci|dir)\s+Env:/i, "This operation may expose environment variables or credentials."],
	[/\b(?:curl|wget|Invoke-WebRequest|Invoke-RestMethod)\b[^\n]*(?:--upload-file\b|--data\b|--data-binary\b|--data-raw\b|--form\b|\s-[dFT]\b|\s-X\s*(?:POST|PUT|PATCH|DELETE)\b|\s-Method\s+(?:Post|Put|Patch|Delete)\b)/i, "This operation may upload data or modify a remote service."],
	[/(?:\||\|&)[ \t]*(?:(?:ba|da|z|k)?sh|powershell|pwsh|iex)\b/i, "This pipeline may execute its input as code."],
];

function sensitivePath(path: string): boolean {
	const normalized = path.replace(/\\/g, "/");
	return /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.ssh|\.aws|\.azure|\.kube|\.gnupg|\.npmrc|\.netrc|\.pypirc|\.git-credentials|credentials(?:\.[^/]*)?|auth\.json|approval-mode\.json|id_rsa(?:\.[^/]*)?|id_ed25519(?:\.[^/]*)?)(?:\/|$)/i.test(normalized)
		|| /(?:^|\/)\.git\/config$/i.test(normalized)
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
	if (path && sensitivePath(path)) return { action: "confirm", reason: "This operation accesses sensitive credentials or approval settings." };
	if ((event.toolName === "write" || event.toolName === "edit") && path && /(?:^|[\\/])(?:AGENTS\.md|SYSTEM\.md|\.git)(?:[\\/]|$)/i.test(path)) {
		return { action: "confirm", reason: "This operation modifies agent instructions or Git internals." };
	}

	if (event.toolName === "bash" || event.toolName === "powershell") {
		const command = typeof input.command === "string" ? input.command : "";
		for (const [pattern, reason] of DANGEROUS_COMMANDS) {
			if (pattern.test(command)) return { action: "confirm", reason };
		}
		if (sensitivePath(command.replace(/[\s"'=;|&]+/g, "/"))) {
			return { action: "confirm", reason: "This command may access sensitive credentials or approval settings." };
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
		if (!inside(resolve(cwd), target)) return { action: "review", reason: "The read target is outside the current project." };
		try {
			const [root, actual] = await Promise.all([canonicalize(cwd), canonicalize(target)]);
			if (sensitivePath(actual)) return { action: "confirm", reason: "The resolved path points to sensitive credentials or approval settings." };
			if (inside(root, actual)) return { action: "allow", reason: "A non-sensitive read-only operation inside the current project." };
		} catch { /* Missing/unresolvable paths do not qualify for automatic allow. */ }
	}
	return { action: "review", reason: "The operation needs contextual model review." };
}
