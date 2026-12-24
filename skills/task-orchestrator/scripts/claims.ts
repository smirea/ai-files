#!/usr/bin/env -S bun --no-env-file
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const PROJECT = "Feedback";

const usage = `Usage: claims.ts <command> [options]

The task orchestrator's claims on the ProcrastiMate project "${PROJECT}", where every app has a
section. A claim is a ProcrastiMate webhook on that project: one naming sections belongs to the
orchestrator of those sections, and one naming none is the catch-all root's (which sets
excludeSectionIds to every live claimed section so ProcrastiMate never delivers an event to both).
No two live hooks share a section, and only one is the catch-all. ProcrastiMate's webhook list is
the registry every machine reads, so this script keeps no state of its own.

Commands:
  repos [--root <dir>]
      Every repo under <dir> (default ~/code) with .agents/task-orchestrator.md, as JSON
      [{repo, section}], and a "problems" list for configs without a \`section\`.

  list
      The project's sections and claims as JSON. Each claim has its webhook id, url, the
      section names it holds (or "all" for the catch-all, with its excludedSections), and its
      delivery state. "unclaimed" lists sections no live hook holds. "legacy" lists live hooks on
      other projects, such as the per-project hooks from before the ${PROJECT} project.

  match <scheduledTaskIds...>
      The claims whose url carries one of these T3 scheduled task ids, as JSON. T3 hides a
      webhook task's url after creating it; ProcrastiMate keeps it.

  claim <url> (--all | <sections...>) [--take] [--dry-run]
      Register <url> as the claim on these sections (names, ignoring case), or with --all as the
      catch-all. Fails, naming the owners, when another live hook holds one of them, unless
      --take: then that hook loses those sections, and is deleted when none are left. Keeps any
      live catch-all's excludeSectionIds synced to the claimed sections. Prints JSON with the
      hook's id, url, signing secret, and what it took from whom.

  release <urls...> [--dry-run]
      Delete the hooks with these urls: a claim that ended, or one whose thread is gone. Updates
      any remaining live catch-all's excludeSectionIds before deleting section hooks.

  sync [--dry-run]
      Reconcile any live catch-all hook's excludeSectionIds with the currently live section claims.

Options:
  --dry-run  Do the reads, then print the writes it would make instead of making them.
  --help     Show this help.`;

type Named = { id: string; name: string };
type Section = Named & { projectId: string };
type Webhook = {
  id: string;
  url: string;
  projectIds: string[];
  sectionIds?: string[];
  excludeSectionIds?: string[];
  createdAt: number;
  deliveredAt: number | null;
  failingSince: number | null;
  lastError: string | null;
  disabledAt: number | null;
};

const args = Bun.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(usage);
  process.exit(0);
}
const command = args[0];
const flags = new Set(args.slice(1).filter((arg) => arg.startsWith("--")));
const positionals: string[] = [];
let root = join(homedir(), "code");
for (let i = 1; i < args.length; i++) {
  const arg = args[i]!;
  if (arg === "--root") root = args[++i] ?? usageFail("--root needs a directory");
  else if (!arg.startsWith("--")) positionals.push(arg);
}
const known: Record<string, string[]> = {
  repos: ["--root"],
  list: [],
  match: [],
  claim: ["--all", "--take", "--dry-run"],
  release: ["--dry-run"],
  sync: ["--dry-run"],
};
if (!command || !(command in known))
  usageFail(command ? `unknown command: ${command}` : "missing command");
for (const flag of flags)
  if (!known[command]!.includes(flag)) usageFail(`\`${command}\` doesn't take ${flag}`);
const dryRun = flags.has("--dry-run");

if (command === "repos") {
  const repos: { repo: string; section: string }[] = [];
  const problems: string[] = [];
  for (const name of readdirSync(root).toSorted()) {
    const config = join(root, name, ".agents/task-orchestrator.md");
    if (!existsSync(config)) continue;
    const front = readFileSync(config, "utf8").match(/^---\n([\s\S]*?)\n---\n/);
    const meta = front ? (Bun.YAML.parse(front[1]!) as Record<string, unknown>) : {};
    if (typeof meta.section === "string" && meta.section.trim())
      repos.push({ repo: join(root, name), section: meta.section.trim() });
    else problems.push(`${config} has no \`section\` in its frontmatter`);
  }
  const bySection = Map.groupBy(repos, (r) => r.section.toLowerCase());
  for (const [, same] of bySection)
    if (same.length > 1)
      problems.push(`section ${same[0]!.section} is claimed by ${same.map((r) => r.repo).join(" and ")}`);
  print({ repos, problems });
} else {
  if (!Bun.which("procrastimate"))
    fail("procrastimate isn't on PATH; run `bun src/setup.ts` in ~/code/scripts");
  const view = procrastimateJson<{ projects: Named[]; sections: Section[] }>([
    "GET",
    "/view?tasks=none",
  ]);
  const project = view.projects.find((p) => p.name.toLowerCase() === PROJECT.toLowerCase());
  if (!project)
    fail(`ProcrastiMate has no project named ${PROJECT}; run \`procrastimate POST /projects '{"name":"${PROJECT}"}'\``);
  const sections = view.sections.filter((s) => s.projectId === project.id);
  const sectionName = new Map(sections.map((s) => [s.id, s.name]));
  const hooks = procrastimateJson<Webhook[]>(["webhook", "list"]);
  const live = (hook: Webhook) => hook.disabledAt === null;
  const onProject = (hook: Webhook) =>
    hook.projectIds.length === 1 && hook.projectIds[0] === project.id;
  const held = (hook: Webhook) => hook.sectionIds ?? [];
  const excluded = (hook: Webhook) => hook.excludeSectionIds ?? [];
  const validSectionIds = new Set(sections.map((s) => s.id));
  const normalizeSectionIds = (ids: readonly string[]) =>
    [...new Set(ids.filter((id) => validSectionIds.has(id)))].toSorted();
  const sameIds = (a: readonly string[], b: readonly string[]) => {
    const left = [...new Set(a)].toSorted();
    const right = [...new Set(b)].toSorted();
    return left.length === right.length && left.every((id, index) => id === right[index]);
  };
  const syncCatchAlls = (catchAlls: readonly Webhook[], nextExcluded: readonly string[]) => {
    const updated: { url: string; excludedSections: string[] }[] = [];
    const unchanged: string[] = [];
    for (const catchAll of catchAlls) {
      if (sameIds(excluded(catchAll), nextExcluded)) {
        unchanged.push(catchAll.url);
        continue;
      }
      updated.push({
        url: catchAll.url,
        excludedSections: nextExcluded.map((id) => sectionName.get(id) ?? id),
      });
      if (!dryRun)
        procrastimate([
          "POST",
          "/webhooks",
          JSON.stringify({
            url: catchAll.url,
            projectIds: [project.id],
            excludeSectionIds: nextExcluded,
          }),
        ]);
    }
    return { updated, unchanged };
  };
  const describe = (hook: Webhook) => {
    const excludedIds = excluded(hook);
    return {
      webhookId: hook.id,
      url: hook.url,
      sections: held(hook).length ? held(hook).map((id) => sectionName.get(id) ?? id) : "all",
      ...(excludedIds.length
        ? { excludedSections: excludedIds.map((id) => sectionName.get(id) ?? id) }
        : {}),
      active: live(hook),
      lastError: hook.lastError,
      failingSince: hook.failingSince,
      deliveredAt: hook.deliveredAt,
    };
  };
  const claims = hooks.filter(onProject);

  if (command === "list") {
    const taken = new Set(claims.filter(live).flatMap(held));
    print({
      project: { id: project.id, name: project.name },
      sections: sections.map((s) => ({ id: s.id, name: s.name })),
      claims: claims.map(describe),
      unclaimed: sections.filter((s) => !taken.has(s.id)).map((s) => s.name),
      legacy: hooks
        .filter((hook) => live(hook) && !onProject(hook))
        .map((hook) => ({
          webhookId: hook.id,
          url: hook.url,
          projects: hook.projectIds.map((id) => view.projects.find((p) => p.id === id)?.name ?? id),
        })),
    });
  } else if (command === "match") {
    if (!positionals.length) usageFail("`match` needs at least one scheduledTaskId");
    print(
      positionals.flatMap((scheduledTaskId) =>
        claims
          .filter((hook) => urlHasTaskId(hook.url, scheduledTaskId))
          .map((hook) => ({ scheduledTaskId, ...describe(hook) })),
      ),
    );
  } else if (command === "claim") {
    const [rawUrl, ...names] = positionals;
    if (!rawUrl) usageFail("`claim` needs <url>");
    const all = flags.has("--all");
    if (all === names.length > 0) usageFail("`claim` takes either --all or section names");
    const url = normalizeUrl(rawUrl);
    const wanted = names.map((name) => {
      const section = sections.find((s) => s.name.toLowerCase() === name.toLowerCase());
      if (!section)
        fail(
          `${PROJECT} has no section ${name}; sections: ${sections.map((s) => s.name).join(", ") || "none"}. \`procrastimate sections ${PROJECT} '${name}'\` adds it`,
        );
      return section.id;
    });
    const others = claims.filter((hook) => normalizeUrl(hook.url) !== url);
    const conflicts = all
      ? others.filter((hook) => live(hook) && !held(hook).length)
      : others.filter((hook) => live(hook) && held(hook).some((id) => wanted.includes(id)));
    if (conflicts.length && !flags.has("--take"))
      fail(
        `already claimed: ${conflicts.map((hook) => `${JSON.stringify(describe(hook).sections)} by ${hook.url}`).join("; ")}. Rerun with --take to take ${all ? "the catch-all" : "those sections"} over`,
      );
    const plan: { url: string; action: "deleted" | "narrowed"; sections: string[] }[] = [];
    for (const hook of conflicts) {
      const left = held(hook).filter((id) => !wanted.includes(id));
      const action = all || !left.length ? "deleted" : "narrowed";
      plan.push({ url: hook.url, action, sections: left.map((id) => sectionName.get(id) ?? id) });
      if (dryRun) continue;
      if (action === "deleted") procrastimate(["webhook", "delete", hook.id]);
      else
        procrastimate([
          "POST",
          "/webhooks",
          JSON.stringify({ url: hook.url, projectIds: [project.id], sectionIds: left }),
        ]);
    }
    const body = all
      ? {
          url,
          projectIds: [project.id],
          sectionIds: [] as string[],
          excludeSectionIds: normalizeSectionIds(others.filter(live).flatMap(held)),
        }
      : { url, projectIds: [project.id], sectionIds: wanted };
    const catchAlls = all ? [] : others.filter((hook) => live(hook) && !held(hook).length);
    const nextCatchAllExcluded = all
      ? []
      : normalizeSectionIds([
          ...others
            .filter(live)
            .flatMap((hook) => held(hook).filter((id) => !wanted.includes(id))),
          ...wanted,
        ]);
    if (dryRun) {
      const catchAllSync = catchAlls.length
        ? syncCatchAlls(catchAlls, nextCatchAllExcluded).updated
        : [];
      print({
        dryRun: true,
        register: body,
        took: plan,
        ...(catchAllSync.length ? { catchAllSync } : {}),
      });
    } else {
      const registered = procrastimateJson<Webhook & { secret: string }>([
        "POST",
        "/webhooks",
        JSON.stringify(body),
      ]);
      // Register the section hook before excluding it from the catch-all so no event falls through a gap.
      const catchAllSync = catchAlls.length
        ? syncCatchAlls(catchAlls, nextCatchAllExcluded).updated
        : [];
      print({
        id: registered.id,
        url: registered.url,
        secret: registered.secret,
        sections: all ? "all" : names,
        ...(all
          ? {
              excludedSections: body.excludeSectionIds!.map((id) => sectionName.get(id) ?? id),
            }
          : {}),
        took: plan,
        ...(catchAllSync.length ? { catchAllSync } : {}),
      });
    }
  } else if (command === "release") {
    if (!positionals.length) usageFail("`release` needs at least one url");
    const urls = new Set(positionals.map(normalizeUrl));
    const doomed = hooks.filter((hook) => urls.has(normalizeUrl(hook.url)));
    const missing = [...urls].filter((url) => !doomed.some((hook) => normalizeUrl(hook.url) === url));
    const remaining = claims.filter((hook) => !urls.has(normalizeUrl(hook.url)));
    const remainingCatchAlls = remaining.filter((hook) => live(hook) && !held(hook).length);
    const nextCatchAllExcluded = normalizeSectionIds(remaining.filter(live).flatMap(held));
    // Re-include released sections on the catch-all before deleting their hooks so no event falls through a gap.
    const catchAllSync = remainingCatchAlls.length
      ? syncCatchAlls(remainingCatchAlls, nextCatchAllExcluded).updated
      : [];
    for (const hook of doomed) if (!dryRun) procrastimate(["webhook", "delete", hook.id]);
    print({
      ...(dryRun && { dryRun: true }),
      deleted: doomed.map(describe),
      notFound: missing,
      ...(catchAllSync.length ? { catchAllSync } : {}),
    });
  } else if (command === "sync") {
    if (positionals.length) usageFail("`sync` takes no positional arguments");
    const catchAlls = claims.filter((hook) => live(hook) && !held(hook).length);
    const nextExcluded = normalizeSectionIds(claims.filter(live).flatMap(held));
    const { updated, unchanged } = syncCatchAlls(catchAlls, nextExcluded);
    print({
      ...(dryRun && { dryRun: true }),
      excludedSections: nextExcluded.map((id) => sectionName.get(id) ?? id),
      updated,
      unchanged,
    });
  }
}

function print(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

function normalizeUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).href;
  } catch {
    fail(`invalid webhook URL: ${rawUrl}; pass the full https:// URL from T3 or \`claims.ts list\``);
  }
}

// T3 embeds encodeURIComponent(scheduledTaskId) as a path segment in its relay and local hook URLs.
function urlHasTaskId(rawUrl: string, taskId: string): boolean {
  let pathname: string;
  try {
    pathname = new URL(rawUrl).pathname;
  } catch {
    return false;
  }
  return pathname.split("/").some((segment) => {
    try {
      return segment !== "" && decodeURIComponent(segment) === taskId;
    } catch {
      return segment === taskId;
    }
  });
}

function procrastimate(cliArgs: string[]): string {
  const result = Bun.spawnSync(["procrastimate", ...cliArgs], { stderr: "pipe" });
  if (result.exitCode !== 0)
    fail(
      `procrastimate ${cliArgs.join(" ")}: ${result.stderr.toString().trim() || result.stdout.toString().trim()}`,
    );
  return result.stdout.toString();
}

function procrastimateJson<T>(cliArgs: string[]): T {
  const output = procrastimate(cliArgs);
  try {
    return JSON.parse(output) as T;
  } catch {
    fail(`procrastimate ${cliArgs.join(" ")} printed no JSON: ${output.slice(0, 200)}`);
  }
}

function usageFail(message: string): never {
  console.error(`claims: ${message}\n\n${usage}`);
  process.exit(1);
}

function fail(message: string): never {
  console.error(`claims: ${message}`);
  process.exit(1);
}
