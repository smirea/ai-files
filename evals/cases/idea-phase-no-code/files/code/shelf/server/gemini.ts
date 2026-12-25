const MODEL = "gemini-3.5-flash";

export async function ask(prompt: string): Promise<string> {
	const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
		method: "POST",
		headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
		body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
		signal: AbortSignal.timeout(20_000),
	});
	if (!r.ok) throw new Error(`Gemini answered ${r.status}`);
	const body = await r.json() as { candidates: { content: { parts: { text: string }[] } }[] };
	return body.candidates[0].content.parts[0].text.trim();
}
