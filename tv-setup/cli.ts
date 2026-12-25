import { parseArgs, type ParseArgsConfig } from "node:util";

let help = "";

export function fail(message: string, showHelp = false): never {
  console.error(`Error: ${message}`);
  if (showHelp) console.error(`\n${help}`);
  process.exit(1);
}

/** Reads the script's flags: `-h`/`--help` prints `helpText`, and an unknown flag or a stray argument fails with it. */
export function parseFlags<const T extends NonNullable<ParseArgsConfig["options"]>>(
  helpText: string,
  options: T,
) {
  help = helpText;
  let parsed;
  try {
    parsed = parseArgs({
      args: Bun.argv.slice(2),
      options: { ...options, help: { type: "boolean", short: "h", default: false } },
      strict: true,
      allowPositionals: false,
    });
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err), true);
  }
  if ((parsed.values as { help?: boolean }).help) {
    console.log(help);
    process.exit(0);
  }
  return parsed.values;
}
