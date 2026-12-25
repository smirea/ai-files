const form = document.querySelector("#add");
const list = document.querySelector("#links");

/** The name starts as the site's domain and can be changed before saving. */
form.url.addEventListener("input", () => {
	if (form.name.dataset.edited) return;
	try { form.name.value = new URL(form.url.value).hostname.replace(/^www\./, ""); } catch { form.name.value = ""; }
});
form.name.addEventListener("input", () => { form.name.dataset.edited = "yes"; });

form.addEventListener("submit", async (event) => {
	event.preventDefault();
	await fetch("/api/links", { method: "POST", body: JSON.stringify({ url: form.url.value, name: form.name.value }) });
	form.reset();
	delete form.name.dataset.edited;
	await show();
});

async function show() {
	const links = await (await fetch("/api/links")).json();
	list.replaceChildren(...links.map((link) => {
		const a = Object.assign(document.createElement("a"), { href: link.url, textContent: link.name });
		const li = document.createElement("li");
		li.append(a);
		return li;
	}));
}

await show();
