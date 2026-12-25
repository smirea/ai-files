import { Database } from "bun:sqlite";

export interface Link {
	id: number;
	url: string;
	name: string;
	savedAt: string;
}

const db = new Database(process.env.SHELF_DB ?? "shelf.sqlite");
db.run("create table if not exists links (id integer primary key, url text not null, name text not null, savedAt text not null)");
db.run("create table if not exists sessions (token text primary key)");

export const listLinks = () => db.query<Link, []>("select * from links order by id desc").all();
export const addLink = (url: string, name: string) =>
	db.query<Link, [string, string, string]>("insert into links (url, name, savedAt) values (?, ?, ?) returning *").get(url, name, new Date().toISOString())!;
export const renameLink = (id: number, name: string) => db.query("update links set name = ? where id = ?").run(name, id);
export const isSession = (token: string) => db.query("select 1 from sessions where token = ?").get(token) !== null;
