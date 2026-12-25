#!/usr/bin/env bun
import { load, save } from "../shared/store.ts";
import { search } from "./search.ts";
import { countTags, renameTag } from "./tags.ts";

const HELP = `jot list                   notes that aren't archived
jot add <title> [body]     add a note
jot search <words>         lines that contain the words
jot tags                   every tag and how often it's used
jot retag <old> <new>      rename a tag everywhere`;

const [command, ...args] = process.argv.slice(2);
const notes = await load();

switch (command) {
	case "list":
		for (const n of notes) if (!n.archived) console.log(`${n.id}  ${n.title}`);
		break;
	case "add":
		notes.push({ id: Math.max(0, ...notes.map((n) => n.id)) + 1, title: args[0], body: args[1] ?? "" });
		await save(notes);
		break;
	case "search":
		for (const line of search(notes, args.join(" "))) console.log(line);
		break;
	case "tags":
		for (const [tag, count] of countTags(notes)) console.log(`${String(count).padStart(3)}  #${tag}`);
		break;
	case "retag":
		console.log(`${renameTag(notes, args[0], args[1])} notes changed`);
		await save(notes);
		break;
	default:
		console.log(HELP);
}
