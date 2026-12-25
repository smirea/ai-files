import { escape } from "../html.ts";
import type { Trip } from "../trip.ts";

export default (trip: Trip) => ({
	title: "Packing",
	body: `<h1>Packing</h1>
${trip.packing.map((group) => `<section>
	<h2>${escape(group.name)}</h2>
	<ul>${group.items.map((item) => `<li><label><input type="checkbox"> ${escape(item)}</label></li>`).join("")}</ul>
</section>`).join("\n")}`,
});
