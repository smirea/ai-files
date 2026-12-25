/** Public holidays per country: a date, days from Easter (E+1), or the nth weekday of a month (5#1Mon, -1 for the last). */
const rules: Record<string, string> = {
	AT: "01-01 01-06 E+1 05-01 E+39 E+50 E+60 08-15 10-26:National_Day 11-01 12-08 12-25 12-26",
	BE: "01-01 E+1 05-01 E+39 E+50 07-21:National_Day 08-15 11-01 11-11 12-25",
	CZ: "01-01 E-2 E+1 05-01 05-08 07-05:Saints_Cyril_and_Methodius 07-06:Jan_Hus_Day 09-28:Czech_Statehood_Day 10-28:Independence_Day 11-17:Freedom_and_Democracy_Day 12-24 12-25 12-26",
	DE: "01-01 E-2 E+1 05-01 E+39 E+50 10-03:German_Unity_Day 12-25 12-26",
	DK: "01-01 E-3 E-2 E+1 E+39 E+50 12-25 12-26",
	EE: "01-01 02-24:Independence_Day E-2 05-01 06-23:Victory_Day 06-24:Midsummer_Day 08-20:Restoration_of_Independence 12-24 12-25 12-26",
	ES: "01-01 01-06 E-2 05-01 08-15 10-12:National_Day 11-01 12-06:Constitution_Day 12-08 12-25",
	FI: "01-01 01-06 E-2 E+1 05-01 E+39 12-06:Independence_Day 12-25 12-26",
	FR: "01-01 E+1 05-01 05-08 E+39 E+50 07-14:Bastille_Day 08-15 11-01 11-11 12-25",
	GB: "01-01 E-2 E+1 5#1Mon:Early_May_Bank_Holiday 5#-1Mon:Spring_Bank_Holiday 8#-1Mon:Summer_Bank_Holiday 12-25 12-26:Boxing_Day",
	HR: "01-01 01-06 E+1 05-01 05-30:Statehood_Day E+60 06-22:Anti-Fascist_Struggle_Day 08-05:Victory_Day 08-15 11-01 11-18:Remembrance_Day 12-25 12-26",
	HU: "01-01 03-15:Revolution_Day E-2 E+1 05-01 E+50 08-20:State_Foundation_Day 10-23:Republic_Day 11-01 12-25 12-26",
	IT: "01-01 01-06 E+1 04-25:Liberation_Day 05-01 06-02:Republic_Day 08-15 11-01 12-08 12-25 12-26",
	LT: "01-01 02-16:State_Restoration_Day 03-11:Independence_Restoration_Day E+1 05-01 06-24:Midsummer_Day 07-06:Statehood_Day 08-15 11-01 11-02:All_Souls'_Day 12-24 12-25 12-26",
	LU: "01-01 E+1 05-01 05-09:Europe_Day E+39 E+50 06-23:National_Day 08-15 11-01 12-25 12-26",
	NL: "01-01 E+1 04-27:King's_Day E+39 E+50 12-25 12-26",
	NO: "01-01 E-3 E-2 E+1 05-01 05-17:Constitution_Day E+39 E+50 12-25 12-26",
	PL: "01-01 01-06 E+1 05-01 05-03:Constitution_Day E+60 08-15 11-01 11-11:Independence_Day 12-24 12-25 12-26",
	PT: "01-01 E-2 04-25:Freedom_Day 05-01 E+60 06-10:Portugal_Day 08-15 10-05:Republic_Day 11-01 12-01:Restoration_of_Independence 12-08 12-25",
	SE: "01-01 01-06 E-2 E+1 05-01 E+39 06-06:National_Day 12-25 12-26",
	SI: "01-01 01-02:New_Year_Holiday 02-08:Prešeren_Day E+1 04-27:Resistance_Day 05-01 05-02:Labour_Day_Holiday 06-25:Statehood_Day 08-15 10-31:Reformation_Day 11-01 12-25 12-26",
	US: "01-01 1#3Mon:Martin_Luther_King_Jr._Day 2#3Mon:Presidents'_Day 5#-1Mon:Memorial_Day 06-19:Juneteenth 07-04:Independence_Day 9#1Mon:Labor_Day 10#2Mon:Columbus_Day 11-11:Veterans_Day 11#4Thu:Thanksgiving 12-25",
};
const names: Record<string, string> = {
	"01-01": "New Year's Day", "01-06": "Epiphany", "E-3": "Maundy Thursday", "E-2": "Good Friday", "E+1": "Easter Monday", "05-01": "Labour Day", "05-08": "Victory Day",
	"E+39": "Ascension Day", "E+50": "Whit Monday", "E+60": "Corpus Christi", "08-15": "Assumption Day", "11-01": "All Saints' Day", "11-11": "Armistice Day",
	"12-08": "Immaculate Conception", "12-24": "Christmas Eve", "12-25": "Christmas Day", "12-26": "Second Day of Christmas",
};

const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

function easter(y: number) {
	const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30;
	const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
	return Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1);
}

function dayOf(rule: string, y: number) {
	if (rule[0] === "E") return iso(easter(y) + Number(rule.slice(1)) * 86_400_000);
	const nth = rule.match(/^(\d+)#(-?\d)(\w+)$/);
	if (!nth) return `${y}-${rule}`;
	const all = Array.from({ length: 31 }, (_, i) => new Date(Date.UTC(y, Number(nth[1]) - 1, i + 1))).filter((d) => d.getUTCMonth() === Number(nth[1]) - 1 && d.toUTCString().startsWith(nth[3]));
	return iso(all.at(Number(nth[2]) > 0 ? Number(nth[2]) - 1 : -1)!.getTime());
}

export const holidays = Object.entries(rules).flatMap(([country, list]) => Array.from({ length: 8 }, (_, i) => 2025 + i).flatMap((y) => list.split(" ").map((entry) => {
	const [rule, name] = entry.split(":");
	return { country, day: dayOf(rule, y), name: name?.replaceAll("_", " ") ?? names[rule] };
}).sort((a, b) => a.day.localeCompare(b.day))));
