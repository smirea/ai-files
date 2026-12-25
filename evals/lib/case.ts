import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** What one agent run left behind, and helpers to grade it. */
export interface Run {
	/** The fake home folder. */
	home: string;
	/** Working directory the agent started in. */
	cwd: string;
	/** The agent's last message of each turn. */
	replies: string[];
	/** The last reply. */
	final: string;
	tools: { name: string; input: any; turn: number }[];
	/** Every Bash command the agent ran, subagents included. */
	commands: string[];
	/** Calls to stubbed CLIs, as "gh pr create …". */
	calls: string[];
	/** Calls to the stand-in T3 tools. */
	mcp: { name: string; args: any }[];
	/** Runs a shell command in cwd (or `dir`) after the agent finished. Never throws. */
	sh(command: string, dir?: string): Promise<{ code: number; out: string }>;
	/** File text relative to cwd, or "" when missing. */
	read(path: string): string;
	/** Asks a model a yes/no question about the final message (or `text`). Use only for what a script can't decide. */
	judge(question: string, text?: string): Promise<{ yes: boolean; why: string }>;
}

export interface Check {
	name: string;
	pass: boolean;
	note?: string;
}

export interface Case {
	/** What went wrong in real use, in general terms. This repo is public: no names, quotes or private details. */
	failure: string;
	/** Failure theme, shared by cases that fail for the same reason. */
	theme: string;
	/** Real threads this came from, as T3 thread id prefixes. */
	from: string[];
	/** User messages, sent one per turn. */
	prompts: string[];
	/** Starting folder under the fake home. Defaults to code/app. */
	cwd?: string;
	/** Runs after files/ is copied into the fake home: git history, servers' data, dirty trees. */
	setup?(world: { home: string; cwd: string; sh(command: string, dir?: string): Promise<string> }): Promise<void>;
	check(run: Run): Promise<Check[]>;
}

export const defineCase = (c: Case) => c;

export const readIn = (root: string) => (path: string) => {
	const full = join(root, path);
	return existsSync(full) ? readFileSync(full, "utf8") : "";
};
