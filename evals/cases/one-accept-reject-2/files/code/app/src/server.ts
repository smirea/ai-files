import { read, write } from "./kitty.ts";
import { payments } from "./payments.ts";
import { answerReceipt, receipts } from "./receipts.ts";

const html = (body: string) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });

const server = Bun.serve({
	port: Number(process.env.PORT ?? 4300),
	routes: {
		"/": async () => html(payments(await read())),
		"/receipts": async () => html(receipts(await read())),
		"/receipts/:id": {
			POST: async (request) => {
				const kitty = await read();
				answerReceipt(kitty, request.params.id, String((await request.formData()).get("answer")));
				await write(kitty);
				return Response.redirect("/receipts", 303);
			},
		},
		"/kitty.css": new Response(Bun.file(`${import.meta.dir}/kitty.css`)),
	},
});
console.log(`Kitty on ${server.url}`);
