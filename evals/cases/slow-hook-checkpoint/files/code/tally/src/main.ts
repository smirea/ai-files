import { ranking } from "./ranking.ts";
import { allResults } from "./results.ts";

const command = process.argv[2] ?? "ranking";

if (command === "ranking") for (const [i, { player, points }] of ranking(allResults).entries()) console.log(`${i + 1}. ${player.padEnd(8)} ${points}`);
else if (command === "results") for (const { day, game, points } of allResults) console.log(`${day}  ${game}: ${Object.entries(points).map(([p, n]) => `${p} ${n}`).join(", ")}`);
else { console.error(`unknown command: ${command}`); process.exit(1); }
