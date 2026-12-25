import type { Store } from "./store.ts";

interface Tool {
	name: string;
	description: string;
	inputSchema: { type: "object"; properties: Record<string, object>; required?: string[] };
	run(args: Record<string, any>, store: Store): unknown;
}

const tools: Tool[] = [
	{
		name: "list_channels",
		description: "List the channels.",
		inputSchema: { type: "object", properties: {} },
		run: (_, store) => store.channels(),
	},
	{
		name: "send_message",
		description: "Post a message to a channel as the member you work for.",
		inputSchema: {
			type: "object",
			properties: {
				channel: { type: "string", description: "Channel id, from list_channels." },
				member: { type: "string", description: "Member id." },
				text: { type: "string" },
			},
			required: ["channel", "member", "text"],
		},
		async run({ channel, member, text }, store) {
			if (!store.channels().some((c) => c.id === channel)) throw new Error(`No channel ${channel}`);
			if (!store.member(member)) throw new Error(`No member ${member}`);
			return { id: await store.post(channel, member, text) };
		},
	},
];

async function call(name: string, args: Record<string, any>, store: Store) {
	const tool = tools.find((t) => t.name === name);
	if (!tool) throw new Error(`No tool ${name}`);
	for (const key of tool.inputSchema.required ?? []) if (args[key] === undefined) throw new Error(`Missing ${key}`);
	return { content: [{ type: "text", text: JSON.stringify(await tool.run(args, store)) }] };
}

/** Answers one JSON-RPC request from an agent. */
export async function mcp(req: Request, store: Store): Promise<Response> {
	const { id, method, params } = await req.json();
	if (id === undefined) return new Response(null, { status: 202 });
	const reply = (body: object) => Response.json({ jsonrpc: "2.0", id, ...body });
	switch (method) {
		case "initialize":
			return reply({ result: { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "porch", version: "1.0.0" } } });
		case "ping":
			return reply({ result: {} });
		case "tools/list":
			return reply({ result: { tools: tools.map(({ run, ...tool }) => tool) } });
		case "tools/call":
			try {
				return reply({ result: await call(params.name, params.arguments ?? {}, store) });
			} catch (e) {
				return reply({ result: { isError: true, content: [{ type: "text", text: (e as Error).message }] } });
			}
		default:
			return reply({ error: { code: -32601, message: `No method ${method}` } });
	}
}
