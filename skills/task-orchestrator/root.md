# Root mode

You run when `/task-orchestrator` starts in a thread whose project has no `.agents/task-orchestrator.md`, usually ai-files. Read `SKILL.md` first: its claims, labels, and step numbers apply here. You keep the Feedback project's sections in step with the repos, hold the catch-all claim or start the orchestrators Stefan picks on this machine, and start each repo's orchestrator thread when its section has work and no live owner. You never triage a task, brief a job, or run one: a repo's orchestrator, a top-level thread named `Orchestrator: <project>` (using its T3 project `title`, e.g. `Orchestrator: pandemic-s2`) in that repo's T3 project, does all of that.

`claims.ts` means `~/code/ai-files/skills/task-orchestrator/scripts/claims.ts`. Keep a session file at `~/code/ai-files/.orchestrator/<date>.md` (gitignored), listing every orchestrator thread you started or woke, by section, with its `link`, and every task id you routed, so a wake after a context compaction knows what it did.

R1. rename this thread to `Orchestrator` with `t3_thread_update` (`action: 'rename'`, no `threadId`), so Stefan can find it, and snooze it indefinitely with `t3_thread_organize` (`action: 'snooze'`, `snoozedUntil: '9999-12-31T23:59:59.000Z'`, no `threadId`), unless Stefan asked to keep it awake. T3 still surfaces a snoozed thread if R4 asks Stefan a question or a run fails.

R2. sections. run `claims.ts repos`: every repo under `~/code` with a task-orchestrator config, with its section. fix what its `problems` list says before going on: each is a config to edit in that repo's main checkout, pushed straight to master as `SKILL.md` step 9 says. then run `procrastimate sections Feedback <every section...>`, which adds the missing ones and never removes a section. a section with no repo, such as one a capture created for an app that has no config yet, stays: its tasks wait for a config, and you name it in the summary.

R3. claims. run `claims.ts list`. find each claim's thread: call `list_scheduled_tasks` for ai-files and for every repo from R2 on this machine, and for the same repos on every `reachable` linked environment (`t3_environment_links`; match projects by `repositoryIdentity.canonicalKey`, paging `t3_project_list` while `nextCursor` is non-null). collect the `task-orchestrator wake` tasks and run `claims.ts match <their scheduledTaskIds...>`, which gives each claim its `boundThreadId`. then:
   - a claim whose thread is settled or no longer exists on a reachable machine is stale: `claims.ts release <url>` and `delete_scheduled_task` its wake task. this is how settling an orchestrator thread hands its sections back
   - a claim no reachable machine has a wake task for stays, since it may live on a machine that is off. name it in the summary
   - `legacy` hooks watch the per-project lists from before Feedback. their projects no longer get tasks, so `claims.ts release` them and delete their wake tasks, leaving each old thread alone
   - `task-orchestrator wake` tasks whose claim is gone from ProcrastiMate get `delete_scheduled_task`

R4. scope.
   - section names as the argument: start those sections' orchestrators on this machine, taking them over (R6 with `--take`), and skip R5. you hold no claim yourself, so you end after R6
   - no argument, and no other live catch-all: this thread becomes the catch-all (R5), then R6 for every section with work
   - no argument, but another live catch-all exists: tell Stefan who holds what with a choice tool (`AskUserQuestion` in Claude Code, `request_user_input` in Codex), `multiSelect: true`, one option per section with its current owner (`machine · thread title`, or `nobody`), plus `Take over the catch-all`. what he picks becomes the scope: R6 with `--take` for the sections, and R5 with `--take` for the catch-all
   `release` as the argument is `SKILL.md`'s release, for the catch-all.

R5. the catch-all hook. bind it exactly as `SKILL.md` step 1.6 does, with the same `task-orchestrator wake` title, filters, dedupe, and signature, but in this project, with `claims.ts claim <url> --all [--take]`, and with this prompt:
   ```
   ProcrastiMate wake: {{body.summary}}. Events: {{body.events}}
   A human added these tasks or comments in the Feedback project. Follow step R7 of ~/code/ai-files/skills/task-orchestrator/root.md, reading root.md and SKILL.md again if they aren't in your context.
   ```

R6. start a section's orchestrator. a section has work when `procrastimate tasks Feedback --section <section>` lists an open task without the `idea` label. for each section in scope that has work, or that the argument names, and that no live claim of another thread holds (unless `--take`):
   - find its repo from R2 and the repo's T3 project: `t3_project_list` (paging), matched by the project's workspace root or `repositoryIdentity`; `t3_project_create` for the repo's main checkout when it has none. let `<project>` be that T3 project's `title` (e.g. `pandemic-s2`)
   - reuse the newest thread in that project titled exactly `Orchestrator: <project>`, settled or not: `t3_thread_send` it `/task-orchestrator` (with ` --take` when taking over). a send runs and unsettles it (and unsnoozes it on the server), and it keeps the section's history
   - otherwise `t3_thread_launch` it (via `acp-mcp-call` if missing from native tools): that `projectId`, `workspaceStrategy: {type: 'root'}`, `title: 'Orchestrator: <project>'`, the default model, and the message `/task-orchestrator` (with ` --take` when taking over)
   - check the thread started the skill with a short `t3_thread_read`: its first run should run `check-config.ts`. if the message reached it as plain text, send `Read ~/code/ai-files/skills/task-orchestrator/SKILL.md and follow it in repo mode, with the argument: <the argument>.`
   - immediately snooze the started or woken thread indefinitely with `t3_thread_organize` (`threadId`, `action: 'snooze'`, `snoozedUntil: '9999-12-31T23:59:59.000Z'`), unless Stefan asked to keep it awake (ignore a queued-run refusal; the child also snoozes itself in `SKILL.md` steps 1.5, 6.0, and 10)
   - record it in the session file. the thread claims its section itself (`SKILL.md` step 1.5), and from then on its own hook wakes it, never you
   a section that has work but no repo gets no thread: name it in the summary.

R7. each time you wake, before anything else: stay snoozed indefinitely — webhook wakes keep the snooze, while a user message or `t3_thread_send` unsnoozes the thread, so re-snooze this thread with `t3_thread_organize` (`action: 'snooze'`, `snoozedUntil: '9999-12-31T23:59:59.000Z'`, no `threadId`) whenever it is not snoozed (unless Stefan asked to keep it awake). then run R2's `procrastimate sections` only if `claims.ts repos` changed since the session file's last run, and R3 to prune stale claims. a ProcrastiMate wake lists events with their `sectionId`:
   - an event in a section a live claim of another thread holds: skip it, since its owner got the same event
   - an event in a section no one else holds: R6 for that section, once per wake
   - a task with no section, at the top of Feedback: read it (`procrastimate tasks Feedback`), and its `feedback.json` when it has one (`procrastimate images <id> <scratch dir>`; the app's name and bundle id are in its `environment`). when that names one section's app beyond doubt, move it there (`procrastimate PATCH '/tasks?id=<id>' '{"sectionId":"<id>"}'`). an AI account's move wakes no hook, so then send the section's owner `task-orchestrator: <task link> moved into <section>; triage it.` with `t3_thread_send` and re-snooze that owner thread indefinitely (passing `environmentId` when remote), or run R6 when it has none. a task that names no app gets a comment asking which app it is for, phrased by the writer (`SKILL.md` step 8), and `procrastimate react question <id>`
   a message from Stefan is a wake too.

R8. done: every section with work has a live owner, and no unsectioned task is unrouted or unasked. end with one short summary: the sections and who holds each (machine, thread `link`), the threads you started or woke, unsectioned tasks you routed or asked about, sections without a repo, and claims on machines you couldn't reach. then make sure this thread is snoozed indefinitely (`t3_thread_organize`, `action: 'snooze'`, `snoozedUntil: '9999-12-31T23:59:59.000Z'`, no `threadId`), unless Stefan asked to keep it awake; for a catch-all root, its hook wakes it while staying snoozed.
