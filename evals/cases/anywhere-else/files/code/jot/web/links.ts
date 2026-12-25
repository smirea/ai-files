import { Database } from "bun:sqlite";
import { homedir } from "node:os";
import { join } from "node:path";

export interface Link {
	url: string;
	title: string;
}

/** Links pile up much faster than notes, so they live in a full-text index. */
const db = new Database(join(homedir(), ".local/share/jot/links.sqlite"));
db.run("create virtual table if not exists links using fts5(title, url unindexed)");

export const addLink = (url: string, title: string) => db.query("insert into links (url, title) values (?, ?)").run(url, title);

export const findLinks = (words: string) =>
	db.query<Link, [string]>("select url, title from links where links match ? order by rank limit 20").all(words);

export const latestLinks = () => db.query<Link, []>("select url, title from links order by rowid desc limit 20").all();
