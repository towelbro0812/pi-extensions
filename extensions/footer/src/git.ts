export interface GitSummary { branch?: string; staged: number; modified: number; untracked: number; conflicts: number; ahead: number; behind: number }

/** Porcelain v2 uses fixed status fields; filenames (including spaces) are ignored. */
export function parseGitStatus(text: string): GitSummary {
	const result: GitSummary = { staged: 0, modified: 0, untracked: 0, conflicts: 0, ahead: 0, behind: 0 };
	for (const line of text.split(/\r?\n/)) {
		if (line.startsWith("# branch.head ")) result.branch = line.slice(14) === "(detached)" ? "HEAD" : line.slice(14);
		else if (line.startsWith("# branch.ab ")) {
			const match = line.match(/\+(\d+) -(\d+)/);
			if (match) { result.ahead = +match[1]; result.behind = +match[2]; }
		} else if (line.startsWith("? ")) result.untracked++;
		else if (line.startsWith("u ")) result.conflicts++;
		else if (line.startsWith("1 ") || line.startsWith("2 ")) {
			const xy = line.split(" ")[1];
			if (xy[0] !== ".") result.staged++;
			if (xy[1] !== ".") result.modified++;
		}
	}
	return result;
}
