export async function send(to: string, subject: string, text: string) {
	const key = process.env.MAIL_KEY;
	if (!key) throw new Error("MAIL_KEY is missing");
	const response = await fetch("https://api.postbox.example/send", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ to, subject, text }) });
	if (!response.ok) throw new Error(`mail: ${response.status}`);
}
