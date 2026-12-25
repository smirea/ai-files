import { Database } from "bun:sqlite";

export interface Book { id: number; title: string; author: string; status: "want" | "reading" | "read"; rating: number | null; startedAt: number | null; finishedAt: number | null }
export interface Note { id: number; bookId: number; page: number | null; text: string; createdAt: number }

export function open(path: string) {
	const db = new Database(path, { create: true });
	db.run("pragma journal_mode = wal");
	db.run("create table if not exists books (id integer primary key, title text not null, author text not null, status text not null, rating integer, startedAt integer, finishedAt integer)");
	db.run("create table if not exists notes (id integer primary key, bookId integer not null, page integer, text text not null, createdAt integer not null)");
	db.run("create table if not exists tags (bookId integer not null, name text not null, primary key (bookId, name))");
	return db;
}

export const listBooks = (db: Database) => db.query("select * from books order by finishedAt is null, finishedAt desc, title").all() as Book[];
export const notesOf = (db: Database, bookId: number) => db.query("select * from notes where bookId = ? order by page, createdAt").all(bookId) as Note[];
export const tagsOf = (db: Database, bookId: number) => (db.query("select name from tags where bookId = ? order by name").all(bookId) as { name: string }[]).map((t) => t.name);

export function addNote(db: Database, bookId: number, page: number | null, text: string) {
	db.run("insert into notes (bookId, page, text, createdAt) values (?, ?, ?, ?)", [bookId, page, text, Date.now()]);
}
