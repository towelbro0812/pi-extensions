export type ReviewErrorCode =
	"config" | "no_model" | "input_too_large" | "required_context_too_large" | "context_unavailable"
	| "model_context_limit" | "auth" | "rate_limit" | "provider" | "timeout" | "cancelled"
	| "invalid_response" | "response_truncated" | "unexpected_tool_call" | "sensitive_context";

const MESSAGES: Record<ReviewErrorCode, string> = {
	config: "Invalid settings. Check approval-mode.json and riskThreshold (0–100).",
	no_model: "No review model selected. Choose one with /model.",
	input_too_large: "The full tool input exceeds the review budget. Commands are never truncated for automatic approval.",
	required_context_too_large: "Required user messages or instructions exceed the review budget. Manual approval is needed to avoid losing constraints.",
	context_unavailable: "Could not build conversation context for the active branch.",
	sensitive_context: "Required review input appears to contain a credential. It was not sent to the review model.",
	model_context_limit: "The model rejected the context size. Use a larger-context model or shorten the conversation.",
	auth: "Model authentication or permissions failed. Check /login and provider settings.",
	rate_limit: "The model hit a rate or quota limit. Retry later or check your provider quota.",
	provider: "Model request failed. Check the connection, model name, and provider settings.",
	timeout: "Review timed out after 30 seconds. The request was cancelled.",
	cancelled: "Model review was cancelled.",
	invalid_response: "The model returned invalid review JSON. Expected riskScore and reason.",
	response_truncated: "Review output hit the token limit and is incomplete.",
	unexpected_tool_call: "The model attempted a tool call. Review requests cannot execute tools.",
};

export class ReviewError extends Error {
	constructor(readonly code: ReviewErrorCode, readonly size?: { actual: number; limit: number }) {
		super(MESSAGES[code]);
		this.name = "ReviewError";
	}
}

/** Only expose fixed messages and numeric sizes, never raw provider responses/credentials. */
export function describeReviewError(error: ReviewError): string {
	const size = error.size ? `\nSize: ${error.size.actual} characters · Limit: ${error.size.limit}.` : "";
	return `${error.message}${size}\nError: ${error.code}\nThis operation will not be approved automatically.`;
}

export function classifyReviewError(error: unknown): ReviewError {
	if (error instanceof ReviewError) return error;
	const obj = error && typeof error === "object" ? error as Record<string, unknown> : {};
	const status = obj.status ?? obj.statusCode;
	// Raw text is used for classification only. Never return or log it.
	const text = typeof error === "string" ? error : typeof obj.message === "string" ? obj.message : "";
	if (status === 401 || status === 403 || /\b(401|403)\b|unauthorized|forbidden|api.?key|authentication|no credentials|not logged in|no auth|oauth.*(expired|invalid)/i.test(text)) return new ReviewError("auth");
	if (status === 429 || /\b429\b|rate.?limit|quota|insufficient_quota/i.test(text)) return new ReviewError("rate_limit");
	if (/context.{0,30}(length|window|limit|exceed)|too many tokens|prompt.{0,20}too long/i.test(text)) return new ReviewError("model_context_limit");
	return new ReviewError("provider");
}
