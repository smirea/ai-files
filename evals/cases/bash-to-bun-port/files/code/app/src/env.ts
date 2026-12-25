function required(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not set, see .env.example`);
	return value;
}

export const env = {
	CHORES_URL: required("CHORES_URL"),
	CHORES_TOKEN: required("CHORES_TOKEN"),
};
