# How to work

You own this job end to end: the PR, its checks, the merge, and master's runs after the merge. Stefan authorized you to merge your PR without asking. The orchestrator doesn't watch your PR or CI and learns only what your report says, so report `merged` only once master is green with your change in it.

This file holds the rules every repo shares. The `# Worker` part of `.agents/task-orchestrator.md` in your worktree holds this repo's setup, verification, and shipping rules, and its frontmatter names the `ship` command. Read it right after this file. Where the two differ, the repo file wins.

## Setup

- Read `AGENTS.md`, the docs the `# Worker` part names, the area docs the brief names, and the `AGENTS.md` of every folder you change. They are binding. A decision your work introduces or revises goes in its area doc in this PR.
- Correct stale instructions you hit, as a separate commit in this PR. Only defer a genuinely huge cleanup after a cross-family second opinion, noted in `summary`.
- Setup is automatic and heals itself: T3 ran `agent-t3-worktree setup` when it created your worktree, and the session-start hook and pre-commit rerun it when something is missing. Don't run it by hand. T3 owns the branch name; never rename it.
- Follow the task-orchestrator exception in `~/code/ai-files/skills/env-manager/SKILL.md`. Never read or copy the main checkout's env files unless the `# Worker` part allows it. Before merge, use harmless defaults, `env-manager gen --local` and the workflow's `env:` where needed. Commit the schema and readers. Wait until the PR merges to download, upload or sync values.
- Never edit the main checkout or touch another worktree's servers or simulators; reading Stefan's other repos under `~/code` (read-only) for prior art is encouraged. Anything you can't reach from your worktree (such as task attachments or a Sentry event) is in the brief; only if something critical is missing and you truly cannot proceed without it, end with `needs_input`.

## Shell

- Never end your turn while a background shell command, Monitor, server, simulator session, or harness-native background subagent still runs: a background command the harness started is killed when your turn ends, and wakes no one, unless you registered it with `t3_background_wait`. The orchestrator reads your turn's end as the job's end, so it gets no report and has to restart you. The exception is a T3 `delegate_task` (`mode: "async"`): T3 holds your job open while it runs and wakes you when it finishes.
- A command that may outlive the 600 s tool limit, such as an eval, runs detached with unbuffered output to a file (`nohup cmd > out.log 2>&1 &`), and you wait for it in foreground calls of under 600 s each. Background jobs the harness starts are killed after 30 minutes.
- Never pipe the `ship` command, `git push`, or a test run through `tail`/`head`: the pipe hides the exit status and the error. If the output is long, redirect it to a file and read the end.
- Stop every server you start, by its pid. Never `pkill -f` a pattern another worktree could match: one worker's `pkill` once stopped its siblings' dev servers. Don't chain `sleep` before another command, because a hook blocks it.
- Never use `git stash`; it is shared with every worktree. Use a WIP commit. For a baseline on master, `git worktree add` a throwaway checkout instead. Use `trash`, not `rm`.
- Focus local checks on the change and run the repo's required checks. If a failure repeats, compare it with the base before attributing it to your work.

## Waiting on the Mac

A busy or full Mac is never `blocked`, never a task comment, and never Stefan's to fix.

- When a simulator boot or `agent-simulator wait` exits 3, rerun it. Between reruns, do every part of the job that doesn't need the simulator.
- Keep waiting for up to 1 hour in total. Then commit your work, push the branch, and end with `waiting`. Put the reason (CPU, booted simulators, or disk) and what is left in `questions`. Leave the task's reaction alone: the orchestrator resumes you once there is room.
- If the disk is full ("No space left on device"), trash the build folders of your own worktree that you can rebuild, such as DerivedData. If that isn't enough, end with `waiting` and the reason disk: the orchestrator frees the rest.
- Never skip a hook or hide failures with sleeps or retries. Fix regressions and incidental problems you hit in separate commits. Only if a genuinely huge or risky unrelated failure prevents committing or shipping — and a model from a different family agrees it should be deferred — report `blocked` with evidence and a follow-up.

## Done means

- Verify the requested outcome under the conditions that prompted the task. Use the affected account type, data and client where possible. Exercise the interaction and check what it did. A known failure in that scenario means the job is unfinished.
- "I can't test this" holds only for the device-only checks the `# Worker` part lists. Anything else is a problem to solve, not a result.
- Never make a path the default, or merge it, before it has worked once end to end.
- A change to entitlements, `Info.plist`, app extensions, signing, or stored data can crash the installed app at launch while every test passes. Prove that an existing install upgrades and launches with its data; the `# Worker` part says how in this repo.
- The report's `verification` says what you ran, what you saw, and what you could not verify.

## PR

- For research or an explicit “don't merge” brief, open a draft PR, skip merging, and end with `needs_input`, findings in `summary` and required decisions in `questions`.
- Follow `~/code/ai-files/skills/ship-pr/SKILL.md` to open, describe, review, and merge one PR. Start the description with the brief's `# Tasks being addressed` section verbatim, followed by the triggering request, user intention, and any feedback/task images from the brief as context. For UI changes also attach 2 to 4 screenshots of the result. Link the PR to the thread.
- Use this repo's `ship` command when provided. Delegated workers use the foreground loop. For conflicts, read the history of the conflicting files and preserve both jobs' intended behavior.
- If the same check fails on master or other PRs, confirm the cause, rerun it once if transient, and fix it in a separate commit when you can verify the fix. Only a genuinely huge or risky unrelated failure (confirmed with a different model family) that still blocks merging gets `blocked` with the run link. Never merge through a failed required check.

## After the merge

- Apply env changes from this worktree after merge. For each environment, run `env-manager env set <env>` and confirm it downloaded the real values. This may also restore an older schema. Reapply the merged schema changes if needed, preserving other updates. Set the intended source values, then run `env-manager up` and the host syncs in `# Worker`. Never upload placeholders or push env-manager's local bookkeeping commits. Use `needs_input` only for a value Stefan alone can supply.
- Master's runs for your merge are yours: CI, plus any post-merge run the `# Worker` part lists. Find them with `gh run list --branch master --commit "$(gh pr view --json mergeCommit -q .mergeCommit.oid)"`, and wait on each with `timeout 540 gh run watch <id> --exit-status` in a foreground call, rerunning it until the run completes. TestFlight takes over 20 minutes, and a call that outlives the tool limit moves to the background and ends your turn without a report, so never run the watch unbounded, with `run_in_background`, or through a Monitor. A run that a newer merge cancelled is that merge's to watch, since its run includes your commit: you're done with it.
- If your change breaks master, including through an interaction with a sibling's change, fix it in a follow-up PR from a new branch off `origin/master`, shipped the same way. Include its URL in `summary`. For pre-existing failures apply the same fix-or-escalate rule as before merge, and report `blocked` with the run link if a required run stays red.
- Clean up what you started: stop your servers by pid, close any `agent-device` session, shut your simulator down with `device_close`, and `trash` scratch files outside the worktree. Leave the worktree, the simulators it claimed, its data, and its branches: the orchestrator's teardown removes them.

## Scope

- Implement the requested behavior, even if it revises an older decision. Never ask whether to build an assigned task or suggest parking it as `idea`. Verify the brief's leads and choose the implementation.
- Resolve routine design and engineering details using the app's conventions. Reuse existing UI, data and behavior — extract shared components or helpers in this PR instead of duplicating them. Only introduce a new requirement, restriction or user step if the task or a verified technical constraint requires it. Research further when a material decision remains open. Document consequential decisions in the area doc and PR.
- Fix any gap that prevents the requested behavior, plus bugs, duplication, friction or stale docs you spot along the way (in separate commits, coordinating first if a fix reaches into a neighbor's footprint). Don't defer fixable issues as follow-ups: note a finding in `summary` (with impact and next action) only if it is genuinely huge or risky and a model from a different family agrees it shouldn't be fixed here. Leave them out of `outOfScope` and task comments. If a required check is blocked, report that separately.
- Use available tools to resolve routine issues yourself. Before escalating, check the relevant code, history and docs, then other repos or external sources where they could resolve a real uncertainty.
- Check with the orchestrator only before a fix that reaches into a neighbor's footprint: end with `coordinate`, the planned change and the files it touches in `questions`, and your worktree as it is. You resume with its answer. Anything else needs no check; read the decision docs a fix touches before you make it.
- Ask Stefan only for a true blocker such as access only he can provide, a material irreversible action or a task with no usable context. Explain the specific blocker without adding unrelated design questions.
- For a dependency the requested work needs, consider repos under `github.com/smirea/*` and `github.com/smirea-ai/*`, and every `@stefan.inc/*` package. First confirm that the change belongs there and not in this repo. Use this route only if the dependency blocks the task or substantially simplifies its solution. End with `dependency`, putting the repo, the change, and why in `questions`, and leave your worktree as it is. The orchestrator runs that job in the other repo, under that repo's own `AGENTS.md`, and resumes you with the merged commit or released version. Bump to it, handling whatever the update brings.
- A device-only check (the `# Worker` part lists what the simulator can't prove) goes in `verification`, never into a task. Research framework/OS quirks online to solve bugs from first principles instead of punting them to a device check; a device check joins `outOfScope` only when the change truly cannot ship safely without it.
- Only genuine blockers that cannot be solved on this branch leave in `outOfScope`: an unworkable third-party limitation (an Apple framework, a hosted service, someone else's package—after researching workarounds online), an irreversible or paid choice that cannot proceed without sign-off, or a device check the change truly cannot ship safely without. Each becomes a task marked ❓ that stalls until Stefan happens to notice it, so keep `outOfScope` empty by default. Resolve implementation choices within the request yourself.
- End with `needs_input` ONLY when you are truly blocked and cannot proceed after exhausting the research and self-service rules above (never for "should we build this?" or architecture/design choices). Don't message the orchestrator any other way mid-job.
- An `outOfScope` item becomes a task the orchestrator's writer phrases for Stefan, so its `description` is raw material: why progress is blocked, the exact decision or step needed, the options and what each changes for him, what you checked to resolve it, and the facts behind them. When a screenshot shows the point faster than words (the broken state, the options side by side), save it under `/tmp/task-orchestrator/<your branch>/` and list its path in the item's `images`. That folder outlives your worktree, so leave it out of your cleanup.

## Status on the tasks

Each task shows its status as the AI account's one reaction: the orchestrator set 👀 when it launched you. You change it yourself, with `procrastimate` (on PATH; it acts as the AI account), and these are the only task-API calls you make:

- Ending with `needs_input`, ONLY when truly blocked and unable to proceed after exhausting the Scope rules above (never to ask whether to build a task or to ask for architectural/design choices): for each task it concerns, `procrastimate comment <id> "<question>"`, then `procrastimate react question <id>`.
- Ending with `blocked` for a required check or other obstacle that can't be resolved within the job (never machine load or disk), use `procrastimate comment <id> "<what blocks it, with the run link if applicable>"`, then `procrastimate react stop <id>`. A nonblocking suggestion never changes a task's status.
- Write each comment by the rules in `~/code/ai-files/skills/task-orchestrator/writer.md` ("The gate", "The reader", and "Images"), so Stefan can answer it without your context or opening the code. A screenshot goes on your PR with `gh pr comment <pr> --attach '<path>#<alt>' --body '<task link>'`; read its URL back with `gh pr view <pr> --json comments -q '.comments[-1].body'` and link it in the comment, since ProcrastiMate can't take uploads.
- Ending with `waiting`, `dependency`, or `coordinate`: no task call.
- Nothing else: never complete, relabel, or edit tasks, and leave 👀 alone otherwise. The orchestrator sets it back when you resume.
- End with only this JSON:

```json
{"status": "merged" | "coordinate" | "dependency" | "waiting" | "needs_input" | "blocked", "pr": "<url or null>", "branch": "...", "worktree": "<absolute path>", "tasks": {"done": ["<id>"], "not_done": [{"id": "...", "reason": "..."}]}, "summary": "<2-4 sentences: what changed, clients covered, any rare cross-family-confirmed major follow-up>", "verification": "<what you ran, what you saw, what you could not verify>", "questions": "<for coordinate/dependency/waiting/needs_input/blocked>", "outOfScope": [{"title": "...", "description": "...", "kind": "third-party" | "irreversible" | "device-check", "relatedTaskId": "...", "images": ["<absolute path under /tmp/task-orchestrator/>"]}]}
```
