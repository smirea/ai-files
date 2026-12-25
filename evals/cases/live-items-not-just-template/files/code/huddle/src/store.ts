import { S3Client } from "bun";

for (const name of ["BUCKET", "S3_ENDPOINT", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) if (!process.env[name]) throw new Error(`Set ${name}`);
const bucket = new S3Client({ bucket: process.env.BUCKET, endpoint: process.env.S3_ENDPOINT });
const json = async <T>(key: string, empty: T): Promise<T> => ((await bucket.exists(key)) ? bucket.file(key).json() : empty);

export const store = {
	page: async (id: string) => ((await bucket.exists(`pages/${id}.html`)) ? bucket.file(`pages/${id}.html`).text() : null),
	list: (name: string) => json<{ id: string; text: string }[]>(`lists/${name}.json`, []),
	async votes(item: string, member?: string) {
		const all = await json<Record<string, number>>(`votes/${item}.json`, {});
		const values = Object.values(all);
		return { mine: member ? all[member] : undefined, voters: Object.keys(all), average: values.length ? values.reduce((a, b) => a + b) / values.length : null };
	},
	async vote(item: string, member: string, value: number) {
		const all = await json<Record<string, number>>(`votes/${item}.json`, {});
		await bucket.write(`votes/${item}.json`, JSON.stringify({ ...all, [member]: value }));
		return this.votes(item, member);
	},
};
