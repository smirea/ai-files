import { escape } from "./html.ts";
import type { Item } from "./trip.ts";

/** An item somebody suggested, with the two buttons that settle it. */
export const suggestionRow = (item: Item) => `<li class="row suggestion"><b>${escape(item.name)}</b><span class="by">${escape(item.suggestedBy!)}</span>
	<form class="settle" method="post" action="/ops"><input type="hidden" name="item" value="${item.id}">
		<button class="keep" name="op" value="keep-item">Keep</button><button class="dismiss" name="op" value="dismiss-item">Dismiss</button>
	</form>
</li>`;
