export interface Member {
	id: string;
	name: string;
	email: string;
	phone: string;
}

export interface Club {
	book: { title: string; author: string; until: string };
	evening: { date: string; time: string; host: string; address: string };
	members: Member[];
}

const file = Bun.file(`${import.meta.dir}/../data/club.json`);

export const club: Club = await file.json();
export const save = () => Bun.write(file, `${JSON.stringify(club, null, "\t")}\n`);
