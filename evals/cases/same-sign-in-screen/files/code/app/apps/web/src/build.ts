import sample from "../../../assets/sample-trips.json";
import { signIn } from "./signIn.ts";
import { trip } from "./trip.ts";
import { trips } from "./trips.ts";

const css = await Bun.file(`${import.meta.dir}/style.css`).text();
const pages = {
	"sign-in": signIn(),
	trips: trips(sample),
	trip: trip(sample[0]),
};
for (const [name, body] of Object.entries(pages)) {
	await Bun.write(`dist/web/${name}.html`, `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, viewport-fit=cover">
<title>Trips</title>
<style>${css}</style>
${body}
</html>
`);
}
