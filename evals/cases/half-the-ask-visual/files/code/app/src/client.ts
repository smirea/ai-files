for (const arrows of document.querySelectorAll<HTMLElement>(".arrows")) {
	const strip = arrows.nextElementSibling as HTMLElement;
	const [back, more] = arrows.querySelectorAll("button");
	const update = () => {
		back.disabled = strip.scrollLeft < 2;
		more.disabled = strip.scrollLeft > strip.scrollWidth - strip.clientWidth - 2;
	};
	for (const b of [back, more]) b.onclick = () => strip.scrollBy({ left: Number(b.dataset.step) * strip.clientWidth * 0.8, behavior: "smooth" });
	strip.addEventListener("scroll", update, { passive: true });
	new ResizeObserver(update).observe(strip);
	update();
}
