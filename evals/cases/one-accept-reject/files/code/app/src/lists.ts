import { escape } from "./html.ts";
import { suggestionRow } from "./suggestionRow.ts";
import type { Trip } from "./trip.ts";

export const lists = (trip: Trip) => `<h1>Lists</h1>
${trip.lists.map((list) => `<section><h2>${escape(list.name)}</h2>
	<ul>${list.items.map((item) => item.suggestedBy ? suggestionRow(item) : `<li class="row"><b>${escape(item.name)}</b></li>`).join("\n")}</ul>
	<form class="edit" method="post" action="/ops"><input type="hidden" name="list" value="${list.id}">
		<input name="name" placeholder="Item" aria-label="Item" required><button name="op" value="suggest-item">Suggest</button>
	</form>
</section>`).join("\n")}`;
