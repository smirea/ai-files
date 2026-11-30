#!/usr/bin/env bun

const usage = `Usage: wake-hook.ts <command> [options]

Matches, registers, and prunes ProcrastiMate webhooks for a task-orchestrator project so one
T3 scheduled task and one ProcrastiMate webhook stay bound per project.

Commands:
  match <project> <scheduledTaskIds...>
      Look up which of the given T3 scheduledTaskIds already have a ProcrastiMate webhook
      (T3 hides webhookUrl after creation, while ProcrastiMate stores the full URL).
      Prints JSON with the best reusable match (if any) and stale single-project webhooks.

  sync <project> <url> [--dry-run]
      Register (or re-enable) <url> in ProcrastiMate for <project>, then delete every other
      single-project webhook watching only <project>. Space-wide and multi-project webhooks
      are left alone. Prints JSON with id, url, secret, and pruned webhook ids.

  prune <project> <keepUrl> [--dry-run]
      Delete every single-project webhook in ProcrastiMate watching only <project> whose URL
      is not <keepUrl>, without re-registering <keepUrl>. Prints JSON with pruned ids.

Options:
  --dry-run  Do the reads and print what would be registered or deleted without writing.
  --help     Show this help.`;

type Project = { id: string; name: string };
type Webhook = {
  id: string;
  url: string;
  projectIds: string[];
  createdAt: number;
  deliveredAt: number | null;
  failingSince: number | null;
  lastError: string | null;
  disabledAt: number | null;
};
type RegisteredWebhook = Webhook & { secret: string };

const rawArgs = Bun.argv.slice(2);
if (rawArgs.includes("--help") || rawArgs.includes("-h")) {
  console.log(usage);
  process.exit(0);
}

const command = rawArgs[0];
if (!command || !["match", "sync", "prune"].includes(command)) {
  usageFail(command ? `unknown command: ${command}` : "missing command");
}

let dryRun = false;
const positionals: string[] = [];
for (const arg of rawArgs.slice(1)) {
  if (arg === "--dry-run") {
    if (command === "match") usageFail("`match` is read-only and does not take --dry-run");
    dryRun = true;
  } else if (arg.startsWith("-")) {
    usageFail(`unknown option: ${arg}`);
  } else {
    positionals.push(arg);
  }
}

if (!Bun.which("procrastimate")) {
  fail("procrastimate isn't on PATH; run `bun src/setup.ts` in ~/code/scripts");
}

if (command === "match") {
  const [project, ...taskIds] = positionals;
  if (!project || taskIds.length === 0) {
    usageFail("`match` needs <project> and at least one <scheduledTaskId>");
  }
  const projectId = resolveProjectId(project);
  const webhooks = listWebhooks();
  const candidates = taskIds
    .flatMap((scheduledTaskId) =>
      webhooks
        .filter((hook) => urlHasTaskId(hook.url, scheduledTaskId))
        .map((hook) => ({ scheduledTaskId, hook })),
    )
    .toSorted((a, b) => {
      const projDiff =
        Number(isSingleProjectHook(b.hook, projectId)) -
        Number(isSingleProjectHook(a.hook, projectId));
      if (projDiff !== 0) return projDiff;
      const activeDiff = Number(b.hook.disabledAt === null) - Number(a.hook.disabledAt === null);
      if (activeDiff !== 0) return activeDiff;
      return b.hook.createdAt - a.hook.createdAt;
    });
  const best = candidates[0] ?? null;
  const keepHref = best ? normalizeUrl(best.hook.url) : null;
  const stale = webhooks.filter(
    (hook) =>
      isSingleProjectHook(hook, projectId) &&
      (keepHref === null || normalizeUrl(hook.url) !== keepHref),
  );
  console.log(
    JSON.stringify(
      {
        projectId,
        matched: best
          ? {
              scheduledTaskId: best.scheduledTaskId,
              webhookId: best.hook.id,
              url: best.hook.url,
              active: best.hook.disabledAt === null,
              matchesProject: isSingleProjectHook(best.hook, projectId),
              disabledAt: best.hook.disabledAt,
              failingSince: best.hook.failingSince,
              lastError: best.hook.lastError,
            }
          : null,
        staleProjectWebhooks: stale.map(summarizeStale),
      },
      null,
      2,
    ),
  );
} else if (command === "sync") {
  if (positionals.length !== 2) {
    usageFail("`sync` needs <project> and <url>");
  }
  const [project, rawUrl] = positionals as [string, string];
  const url = normalizeUrl(rawUrl);
  const projectId = resolveProjectId(project);
  const webhooks = listWebhooks();
  const existing = webhooks.find((hook) => normalizeUrl(hook.url) === url);
  const stale = webhooks.filter(
    (hook) => isSingleProjectHook(hook, projectId) && normalizeUrl(hook.url) !== url,
  );
  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          projectId,
          register: {
            action: !existing ? "create" : existing.disabledAt !== null ? "re-enable" : "update",
            url,
          },
          wouldPrune: stale.map(summarizeStale),
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }
  const registered = runProcrastimateJson<RegisteredWebhook>(["webhook", "register", url, project]);
  const keepHref = normalizeUrl(registered.url);
  const pruned: string[] = [];
  for (const hook of stale) {
    if (normalizeUrl(hook.url) === keepHref) continue;
    runProcrastimate(["webhook", "delete", hook.id]);
    pruned.push(hook.id);
  }
  console.log(
    JSON.stringify(
      {
        id: registered.id,
        url: registered.url,
        secret: registered.secret,
        pruned,
      },
      null,
      2,
    ),
  );
} else if (command === "prune") {
  if (positionals.length !== 2) {
    usageFail("`prune` needs <project> and <keepUrl>");
  }
  const [project, rawKeepUrl] = positionals as [string, string];
  const keepUrl = normalizeUrl(rawKeepUrl);
  const projectId = resolveProjectId(project);
  const webhooks = listWebhooks();
  if (!webhooks.some((hook) => normalizeUrl(hook.url) === keepUrl)) {
    fail(
      `no registered ProcrastiMate webhook matches ${keepUrl}; run \`wake-hook.ts sync ${JSON.stringify(project)} ${JSON.stringify(keepUrl)}\` to register it first`,
    );
  }
  const stale = webhooks.filter(
    (hook) => isSingleProjectHook(hook, projectId) && normalizeUrl(hook.url) !== keepUrl,
  );
  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          projectId,
          keepUrl,
          wouldPrune: stale.map(summarizeStale),
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }
  const pruned: string[] = [];
  for (const hook of stale) {
    runProcrastimate(["webhook", "delete", hook.id]);
    pruned.push(hook.id);
  }
  console.log(JSON.stringify({ projectId, keepUrl, pruned }, null, 2));
}

function summarizeStale(hook: Webhook) {
  return {
    id: hook.id,
    url: hook.url,
    disabledAt: hook.disabledAt,
    lastError: hook.lastError,
  };
}

function isSingleProjectHook(hook: Webhook, projectId: string): boolean {
  return hook.projectIds.length === 1 && hook.projectIds[0] === projectId;
}

function normalizeUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).href;
  } catch {
    fail(
      `invalid webhook URL: ${rawUrl}; pass the full https:// webhook URL from T3 or \`procrastimate webhook list\``,
    );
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
  for (const segment of pathname.split("/")) {
    if (!segment) continue;
    try {
      if (decodeURIComponent(segment) === taskId) return true;
    } catch {
      if (segment === taskId) return true;
    }
  }
  return false;
}

function resolveProjectId(nameOrId: string): string {
  const view = runProcrastimateJson<{ projects: Project[] }>(["GET", "/view"]);
  const matches = view.projects.filter((p) => p.id === nameOrId || p.name === nameOrId);
  if (matches.length !== 1) {
    fail(
      `expected one ProcrastiMate project named ${JSON.stringify(nameOrId)}, found ${matches.length}; projects: ${view.projects.map((p) => p.name).join(", ")}`,
    );
  }
  return matches[0]!.id;
}

function listWebhooks(): Webhook[] {
  return runProcrastimateJson<Webhook[]>(["webhook", "list"]);
}

function runProcrastimate(args: string[]): string {
  const result = Bun.spawnSync(["procrastimate", ...args], { stderr: "pipe" });
  if (result.exitCode !== 0) {
    const err = result.stderr.toString().trim() || result.stdout.toString().trim();
    fail(`procrastimate ${args.join(" ")}: ${err}`);
  }
  return result.stdout.toString();
}

function runProcrastimateJson<T>(args: string[]): T {
  const output = runProcrastimate(args);
  try {
    return JSON.parse(output) as T;
  } catch {
    fail(`procrastimate ${args.join(" ")} returned invalid JSON`);
  }
}

function usageFail(message: string): never {
  console.error(`wake-hook: ${message}\n\n${usage}`);
  process.exit(1);
}

function fail(message: string): never {
  console.error(`wake-hook: ${message}`);
  process.exit(1);
}
