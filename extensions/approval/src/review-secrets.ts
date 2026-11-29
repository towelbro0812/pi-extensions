// Best-effort recognition of explicit credentials, not a general secret scanner.
const SECRET_VALUE = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\bauthorization\s*:\s*(?:bearer|basic)\s+[\w+/=.-]+|\b(?:api[_-]?key|(?:access[_-]?|auth[_-]?|refresh[_-]?)token|password|client[_-]?secret)\b["']?\s*[:=]\s*["']?[\w+/=.-]+|\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-(?:proj-)?[A-Za-z0-9_-]{20,})\b/i;
const SECRET_FIELD = /^(?:authorization|api[_-]?key|(?:access[_-]?|auth[_-]?|refresh[_-]?)token|password|client[_-]?secret|private[_-]?key)$/i;

export function hasRecognizableSecret(value: unknown): boolean {
	if (typeof value === "string") return SECRET_VALUE.test(value);
	if (Array.isArray(value)) return value.some(hasRecognizableSecret);
	if (value && typeof value === "object") {
		return Object.entries(value).some(([key, entry]) => (SECRET_FIELD.test(key) && typeof entry === "string" && entry.trim() !== "") || hasRecognizableSecret(entry));
	}
	return false;
}
