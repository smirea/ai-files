import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export interface FileRef { key: string; name: string; type: string; size: number }
export interface Message { id: number; channel: string; author: string; text: string; at: number; files: FileRef[] }

export const maxFile = 20 * 1024 * 1024;

export class Store {
	private db: Database;
	private files: string;

	constructor(dir: string) {
		this.files = join(dir, "files");
		mkdirSync(this.files, { recursive: true });
		this.db = new Database(join(dir, "porch.sqlite"));
		this.db.exec(`
			CREATE TABLE IF NOT EXISTS channels (id TEXT PRIMARY KEY, name TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE);
			CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, channel TEXT NOT NULL REFERENCES channels(id), author TEXT NOT NULL REFERENCES members(id), text TEXT NOT NULL, at INTEGER NOT NULL);
			CREATE TABLE IF NOT EXISTS files (key TEXT PRIMARY KEY, message INTEGER NOT NULL REFERENCES messages(id), name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL);
			INSERT OR IGNORE INTO channels VALUES ('trips', 'Trips'), ('dinners', 'Dinners');
			INSERT OR IGNORE INTO members VALUES ('ana', 'Ana', 'ana@example.org'), ('bo', 'Bo', 'bo@example.org'), ('kim', 'Kim', 'kim@example.org');
		`);
	}

	channels() {
		return this.db.query<{ id: string; name: string }, []>("SELECT * FROM channels ORDER BY name").all();
	}

	member(id: string) {
		return this.db.query<{ id: string; name: string; email: string }, [string]>("SELECT * FROM members WHERE id = ?").get(id);
	}

	messages(channel: string): Message[] {
		const files = this.db.query<FileRef, [number]>("SELECT key, name, type, size FROM files WHERE message = ? ORDER BY rowid");
		return this.db.query<Omit<Message, "files">, [string]>("SELECT * FROM messages WHERE channel = ? ORDER BY id").all(channel)
			.map((m) => ({ ...m, files: files.all(m.id) }));
	}

	async post(channel: string, author: string, text: string, files: File[] = []) {
		const { id } = this.db.query<{ id: number }, [string, string, string, number]>("INSERT INTO messages (channel, author, text, at) VALUES (?, ?, ?, ?) RETURNING id").get(channel, author, text, Date.now())!;
		for (const file of files) {
			const key = crypto.randomUUID();
			await Bun.write(join(this.files, key), file);
			this.db.run("INSERT INTO files VALUES (?, ?, ?, ?, ?)", [key, id, file.name, file.type || "application/octet-stream", file.size]);
		}
		return id;
	}

	file(key: string) {
		const ref = this.db.query<FileRef, [string]>("SELECT key, name, type, size FROM files WHERE key = ?").get(key);
		return ref && { ...ref, body: Bun.file(join(this.files, key)) };
	}
}
