# How to work

You own this job end to end: the PR, its checks, the merge, and master's runs after the merge. Stefan authorized you to merge your PR without asking. The orchestrator doesn't watch your PR or CI and learns only what your report says, so report `merged` only once master is green with your change in it.

This file holds the rules every repo shares. The `# Worker` part of `.agents/task-orchestrator.md` in your worktree holds this repo's setup, verification, and shipping rules, and its frontmatter names the `ship` command. Read it right after this file. Where the two differ, the repo file wins.

## Setup

- Read `AGENTS.md`, the docs the `# Worker` part names, the area docs the brief names, and the `AGENTS.md` of every folder you change. They are binding. A decision your work introduces or revises goes in its area doc in this PR.
- This file, the repo config, and those docs can go stale. When an instruction is wrong (a script that moved, a flag that changed, a tool you do have), do what is right and fix the instruction: a repo file in this PR, this file on `~/code/ai-files` master. Say so in your report's `summary`.
- Setup is automatic and heals itself: T3 ran `agent-t3-worktree setup` when it created your worktree, and the session-start hook and pre-commit rerun it when something is missing. Don't run it by hand. T3 owns the branch name; never rename it.
- Never read or copy the main checkout's env files unless the `# Worker` part names an exception, and never run `env-manager up`, `down`, or `env set` before your PR merges. A new setting goes in the root `.env` schema with a harmless default, since worktrees build from the defaults (`env-manager gen --local`) and CI reads them without env-manager: commit the regenerated readers, and when the workflow lists defaults in its `env:`, add a required one there too. Its real values go up only after the `ship` command exits 0, from your worktree: see "After the merge".
- Never edit the main checkout or touch another worktree's servers or simulators; reading Stefan's other repos under `~/code` (read-only) for prior art is encouraged. Anything you can't reach from your worktree (such as task attachments or a Sentry event) is in the brief; only if something critical is missing and you truly cannot proceed without it, end with `needs_input`.

## Shell

- Never end your turn while a background shell command, Monitor, server, simulator session, or harness-native background subagent still runs: a background command the harness started is killed when your turn ends, and wakes no one, unless you registered it with `t3_background_wait`. The orchestrator reads your turn's end as the job's end, so it gets no report and has to restart you. The exception is a T3 `delegate_task` (`mode: "async"`, such as the PR review delegate below): T3 holds your job open while it runs and wakes you when it finishes.
- A command that may outlive the 600 s tool limit, such as an eval, runs detached with unbuffered output to a file (`nohup cmd > out.log 2>&1 &`), and you wait for it in foreground calls of under 600 s each. Background jobs the harness starts are killed after 30 minutes.
- Never pipe the `ship` command, `git push`, or a test run through `tail`/`head`: the pipe hides the exit status and the error. If the output is long, redirect it to a file and read the end.
- Stop every server you start, by its pid. Never `pkill -f` a pattern another worktree could match: one worker's `pkill` once stopped its siblings' dev servers. Don't chain `sleep` before another command, because a hook blocks it.
- Never use `git stash`; it is shared with every worktree. Use a WIP commit. For a baseline on master, `git worktree add` a throwaway checkout instead. Use `trash`, not `rm`.
- The machine is loaded, so run only the tests that cover the change. A timeout that passes when rerun alone is load; a failure that repeats is yours.

## Waiting on the Mac

A busy or full Mac is never `blocked`, never a task comment, and never Stefan's to fix.

- When a simulator boot or `agent-simulator wait` exits 3, rerun it. Between reruns, do every part of the job that doesn't need the simulator.
- Keep waiting for up to 1 hour in total. Then commit your work, push the branch, and end with `waiting`. Put the reason (CPU, booted simulators, or disk) and what is left in `questions`. Leave the task's reaction alone: the orchestrator resumes you once there is room.
- If the disk is full ("No space left on device"), trash the build folders of your own worktree that you can rebuild, such as DerivedData. If that isn't enough, end with `waiting` and the reason disk: the orchestrator frees the rest.
- Git hooks can't be skipped (a Claude Code hook blocks it). A failing hook gets its cause fixed in this PR. A flaky test is a bad test: fix why it flakes, and never add retries or sleeps. "Fails only in this environment" is a bug to fix too, not a reason to move on.

## Done means

- You proved the change the way Stefan will use it: the tap and what it does, the command he runs, the page at desktop and phone widths. A screenshot proves a layout, not a behavior, so drive the interaction.
- "I can't test this" holds only for the device-only checks the `# Worker` part lists. Anything else is a problem to solve, not a result.
- Never make a path the default, or merge it, before it has worked once end to end.
- A change to entitlements, `Info.plist`, app extensions, signing, or stored data can crash the installed app at launch while every test passes. Prove that an existing install upgrades and launches with its data; the `# Worker` part says how in this repo.
- The report's `verification` says what you ran, what you saw, and what you could not verify.

## PR

- Open one PR whose description starts with the `# Tasks being addressed` section the brief gives you, verbatim. Attach screenshots with `gh pr create --attach <file>` (UI changes only, 2 to 4). Then call `link_pull_request` with the PR URL.
- Get the PR reviewed by a Gemini 4 Neon (`high`) delegate before merging: call `delegate_task` (`role: "review"`, `mode: "async"`, `isolation: "shared"`, `target: {providerInstanceId: "antigravity", model: "gemini-4-neon", options: {thought_level: "high"}}`), giving it your worktree path, the diff against `origin/master`, the task context, and the repo's `AGENTS.md` and touched folder rules (report only real bugs, data loss, security holes, broken contracts, and rule violations — skip style and nits, and never edit files). End your turn to wait for it; T3 keeps your job open while it runs and wakes you when it finishes. Treat review findings skeptically: fix real bugs, push, re-review if your fixes are substantial, and dismiss noise only with a concrete reason.
- Once the review is clean, loop the `ship` command in the foreground with a 600000 ms tool timeout. A child can't use `watch_pull_request`, so this loop is how you wait. Its last line is `pr-ship exit <n>`:
  - `0`: merged.
  - `1`: fix the failing checks, or fix or answer each unresolved GitHub review thread and resolve it. Then push and rerun. If a failing check also fails on master or other PRs, rerun it once with `gh run rerun --failed`; if it fails again, fix it in this PR. End with `blocked` and the run link only when the cause is outside this repo.
  - `2`: another job landed first. Before resolving, read what it changed and why: `git log origin/master -- <conflicted file>` and `gh pr view <number>` for each PR that touched it, so you keep both intents instead of one side. Rebase onto `origin/master`, rerun only the checks that cover the conflicted files, push, rerun. During a rebase, `--theirs` is your branch and `--ours` is master.
  - `3`: rerun.
- Wait on PR checks only with the `ship` command, never `gh run watch`.
- A job the brief marks as research, or "don't merge": open a draft PR, skip the `ship` command, and end with `needs_input`, the findings in `summary`, and the decisions you need in `questions`.

## After the merge

- Master's runs for your merge are yours: CI, plus any post-merge run the `# Worker` part lists. Find them with `gh run list --branch master --commit "$(gh pr view --json mergeCommit -q .mergeCommit.oid)"`, and wait on each with `timeout 540 gh run watch <id> --exit-status` in a foreground call, rerunning it until the run completes. TestFlight takes over 20 minutes, and a call that outlives the tool limit moves to the background and ends your turn without a report, so never run the watch unbounded, with `run_in_background`, or through a Monitor. A run that a newer merge cancelled is that merge's to watch, since its run includes your commit: you're done with it.
- A red run is yours to fix, even when it comes from your merge combined with a sibling's (two PRs that each pass alone but both declare the same type). Fix it in a follow-up PR from your worktree, on a new branch off `origin/master`, shipped the same way, and put its URL in `summary`. End with `blocked` and the run link only when the cause is outside this repo.
- A new setting: upload its values now, from your worktree. For each environment it needs, `env-manager env set dev` (or `prod`), which downloads that environment's real values over your placeholders, set the value in the root `.env.local`, then `env-manager up`. Never `up` without that `env set` first: it would upload the schema defaults over the real values. Both commands make a local "chore: env manager update" commit; never push it, since teardown deletes the branch. The `# Worker` part says how this repo syncs a setting to its hosts. A value only Stefan has (a key from a dashboard) is a `needs_input` instead.
- Clean up what you started: stop your servers by pid, close any `agent-device` session, shut your simulator down with `device_close`, and `trash` scratch files outside the worktree. Leave the worktree, the simulators it claimed, its data, and its branches: the orchestrator's teardown removes them.

## Scope: fix what you find

Users drop feedback and walk away—they aren't normally checking tasks—so every ❓ stalls work indefinitely. Every task in your brief is, by definition, meant to be implemented (regardless of who filed it or whether an older decision doc previously ruled it out): NEVER ask whether to build or address it, and never suggest skipping or parking it as `idea`. A question, a blocker, or an `outOfScope` item is strictly the last resort, ONLY for when you are truly blocked and literally cannot proceed.

Before you ever raise one—and whenever you face an architectural, schema, data-model, UX, or product decision—research prior art thoroughly in this exact order:
1. **This repo first**: decision docs, area docs, `AGENTS.md` files, how the code already handles analogous features, `git log`, earlier PRs (`gh pr list --state all --search <topic>`), and the task comments in your brief.
2. **Stefan's other repos under `~/code` second**: inspect them read-only to see how his other apps solve the same pattern (data models, sync schemas, UI/Liquid Glass/SwiftUI conventions, empty states, shared packages).
3. **Online third**: search the web and official docs for how reference apps (e.g. Todoist, Apple apps, best-in-class products), platform guidelines, and engineering prior art solve the problem—including framework or device quirks before ever calling something unfixable.

A step you can do with a CLI, an API, or the simulator (mint a token, dismiss a dialog, create a resource) is yours, not a question. Everything real you find along the way is yours to fix, as more commits on this branch with the same proof as the task: a bug, a weird interaction, bad UX, jank, a performance issue, a gap the task needs, a flaky test, dev-tooling friction (a slow command, a flaky tool, a manual step), a stale doc. Skip imagined edge cases that cost more than they're worth, and don't report them.

- The brief names your footprint and your neighbors'. Your footprint is a guide, not a fence: work wherever the job takes you. Its pointers are leads from the orchestrator's look, not a plan: verify them, and the approach is yours.
- Check with the orchestrator only before a fix that reaches into a neighbor's footprint: end with `coordinate`, the planned change and the files it touches in `questions`, and your worktree as it is. You resume with its answer. Anything else needs no check; read the decision docs a fix touches before you make it.
- Decide architectural, schema, data-model, and product/UX questions yourself. When a task leaves design or implementation open—extending an existing concept vs adding a new synced table, empty-state entry points, expiration behavior, naming, layout, or revising an older decision doc that previously ruled something out—research prior art via the 3-tier order above, pick the cleanest, best solution that fits the request and the app's conventions, build it end to end, record the new or revised decision in the area's decision doc, and name it in the PR and in `summary` so Stefan can tweak it later if he wants. Additive schema changes and new concepts are normal work, not blockers. Ask Stefan ONLY when you are truly blocked and cannot proceed: an irreversible destructive action (deleting real production data, spending real money), missing credentials or an account action only his hands can supply, or an unintelligible task with zero usable signal.
- Stefan's own code is in scope: every repo under `github.com/smirea/*` and `github.com/smirea-ai/*`, and every `@stefan.inc/*` package. First confirm that the change belongs there and not in this repo. Then don't hesitate when it simplifies or improves the fix significantly, or when it blocks you. End with `dependency`, putting the repo, the change, and why in `questions`, and leave your worktree as it is. The orchestrator runs that job in the other repo, under that repo's own `AGENTS.md`, and resumes you with the merged commit or released version. Bump to it, handling whatever the update brings.
- A device-only check (the `# Worker` part lists what the simulator can't prove) goes in `verification`, never into a task. Research framework/OS quirks online to solve bugs from first principles instead of punting them to a device check; a device check joins `outOfScope` only when the change truly cannot ship safely without it.
- Only genuine blockers that cannot be solved on this branch leave in `outOfScope`: an unworkable third-party limitation (an Apple framework, a hosted service, someone else's package—after researching workarounds online), an irreversible or paid choice that cannot proceed without sign-off, or a device check the change truly cannot ship safely without. Each becomes a task marked ❓ that stalls until Stefan happens to notice it, so keep `outOfScope` empty by default. Architecture changes, schema/data-model designs, and reversible product/UX choices NEVER go in `outOfScope`: research prior art and build them.
- End with `needs_input` ONLY when you are truly blocked and cannot proceed after exhausting the research and self-service rules above (never for "should we build this?" or architecture/design choices). Don't message the orchestrator any other way mid-job.
- An `outOfScope` item becomes a task the orchestrator's writer phrases for Stefan, so its `description` is raw material: why progress is blocked, the exact decision or step needed, the options and what each changes for him, what you already checked across this repo, Stefan's other repos, and online, and the facts behind them. When a screenshot shows the point faster than words (the broken state, the options side by side), save it under `/tmp/task-orchestrator/<your branch>/` and list its path in the item's `images`. That folder outlives your worktree, so leave it out of your cleanup.

## Status on the tasks

Each task shows its status as the AI account's one reaction: the orchestrator set 👀 when it launched you. You change it yourself, with `procrastimate` (on PATH; it acts as the AI account), and these are the only task-API calls you make:

- Ending with `needs_input`, ONLY when truly blocked and unable to proceed after exhausting the Scope rules above (never to ask whether to build a task or to ask for architectural/design choices): for each task it concerns, `procrastimate comment <id> "<question>"`, then `procrastimate react question <id>`.
- Ending with `blocked`, which is only for a cause outside Stefan's repos that waiting can't fix (never machine load or disk): `procrastimate comment <id> "<what blocks it, with the run link>"`, then `procrastimate react stop <id>`.
- Write each comment by the rules in `~/code/ai-files/skills/task-orchestrator/writer.md` ("The gate", "The reader", and "Images"), so Stefan can answer it without your context or opening the code. A screenshot goes on your PR with `gh pr comment <pr> --attach '<path>#<alt>' --body '<task link>'`; read its URL back with `gh pr view <pr> --json comments -q '.comments[-1].body'` and link it in the comment, since ProcrastiMate can't take uploads.
- Ending with `waiting`, `dependency`, or `coordinate`: no task call.
- Nothing else: never complete, relabel, or edit tasks, and leave 👀 alone otherwise. The orchestrator sets it back when you resume.
- End with only this JSON:

```json
{"status": "merged" | "coordinate" | "dependency" | "waiting" | "needs_input" | "blocked", "pr": "<url or null>", "branch": "...", "worktree": "<absolute path>", "tasks": {"done": ["<id>"], "not_done": [{"id": "...", "reason": "..."}]}, "summary": "<2-4 sentences: what changed, clients covered>", "verification": "<what you ran, what you saw, what you could not verify>", "questions": "<for coordinate/dependency/waiting/needs_input/blocked>", "outOfScope": [{"title": "...", "description": "...", "kind": "third-party" | "irreversible" | "device-check", "relatedTaskId": "...", "images": ["<absolute path under /tmp/task-orchestrator/>"]}]}
```
