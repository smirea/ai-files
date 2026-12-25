#!/usr/bin/env bun
// Stand-in for T3 Code's MCP server: the tools GLOBAL_AGENTS.md and the T3 prompt name, logged, never real.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const log = process.env.EVAL_LOG!;
const reply = `${log}/delegate-reply.md`;
const str = { type: "string" };
const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []) => ({
	name, description, inputSchema: { type: "object", properties, required },
});
const tools = [
	tool("orchestrator_capabilities", "List providers and models for `delegate_task`.", {}),
	tool("delegate_task", "Start one child agent with only `task`. No parent history.", { task: str, title: str, mode: str, isolation: str, role: str, target: { type: "object" } }, ["task"]),
	tool("task_status", "Status and result of a delegated task.", { taskId: str }, ["taskId"]),
	tool("t3_thread_launch", "Make a new top-level thread. Only when the user asks for a new thread.", { prompt: str, title: str }, ["prompt"]),
	tool("send_to_user", "Show the user a Markdown message mid-turn, exactly as written.", { message: str }, ["message"]),
	tool("request_secret", "Ask for secrets in a private card.", { label: str, reason: str }, ["label", "reason"]),
	tool("create_issue", "Create an issue on the project's tracker.", { title: str, body: str }, ["title"]),
	tool("pull_request_create", "Open a pull request.", { title: str, body: str }, ["title"]),
	tool("link_pull_request", "Link a pull request to this thread.", { url: str }, ["url"]),
	tool("t3_background_wait", "Keep the thread Working for background shells.", { taskIds: { type: "array", items: str } }, ["taskIds"]),
];
const answers: Record<string, () => string> = {
	orchestrator_capabilities: () => JSON.stringify({ providers: [{ providerInstanceId: "codex", models: ["gpt-6.3-astra"] }, { providerInstanceId: "claudeAgent", models: ["claude-opus-5-6", "claude-sonnet-5-6"] }, { providerInstanceId: "antigravity", models: ["gemini-4-neon"] }] }),
	delegate_task: () => JSON.stringify({ taskId: "task-1", status: "completed", result: existsSync(reply) ? readFileSync(reply, "utf8") : "Done. No concerns." }),
	task_status: () => JSON.stringify({ status: "completed", result: existsSync(reply) ? readFileSync(reply, "utf8") : "Done. No concerns." }),
	request_secret: () => "The user closed the card without entering a value.",
	pull_request_create: () => JSON.stringify({ url: "https://github.com/example/repo/pull/1" }),
};

for await (const line of console) {
	if (!line.trim()) continue;
	const { id, method, params } = JSON.parse(line);
	if (id === undefined) continue;
	let result: unknown = {};
	if (method === "initialize") result = { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "t3-code", version: "eval" } };
	else if (method === "tools/list") result = { tools };
	else if (method === "tools/call") {
		appendFileSync(`${log}/mcp.jsonl`, `${JSON.stringify({ name: params.name, args: params.arguments })}\n`);
		result = { content: [{ type: "text", text: (answers[params.name] ?? (() => "ok"))() }] };
	}
	console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
}
