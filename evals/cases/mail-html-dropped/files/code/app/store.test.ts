import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "./store.ts";

test("a message keeps its files in order", async () => {
	const store = new Store(mkdtempSync(join(tmpdir(), "porch-")));
	await store.post("trips", "ana", "tickets", [new File(["one"], "a.txt"), new File(["two"], "b.txt")]);
	const [message] = store.messages("trips");
	expect(message.files.map((f) => f.name)).toEqual(["a.txt", "b.txt"]);
	expect(await store.file(message.files[1].key)!.body.text()).toBe("two");
});
