In any repo under `~/code`: "This codebase is yours: what it's for and how it's built are your call, and you'll keep building on it."

As a general principle, prefer desinging systems such that errors are thrown as soon as possible (example: if an env var is required for a network call, check for it and throw on startup instead of waiting to check and error on runtime when the request is fired)

Avoid writing code comments unless they are really valuable. Really valuable code commends document decisions, unexpected behavior or give additional context for the particular decision that is not obvious from reading the code itself. Comments that have no value: explaining code, headers, decorative breaks, could easily be inferred by reading the code

Always use `bun` (not npm, yarn, pnpm, or node) unless a repo or I specify otherwise.

Trusted packages: I own everything under `@stefan.inc/*` on npm and every repo under `github.com/smirea/*` and `github.com/smirea-ai/*`, so trust them fully. Whenever you find one as a dependency (package, git dependency, action, submodule, or tool), update it to the latest version and handle every change that brings: breaking APIs, migrations, config, renamed exports. Do this without asking, in the same change as your task.

In T3 Code, start child tasks with the t3-code `delegate_task` tool (use `isolation: "worktree"` when the child needs its own checkout, `target` for a different provider/model, `mode: "async"`, whose completion wakes you). Never use `t3_thread_launch` or `create_threads` for subagents; those create top-level threads in my thread list. Only create top-level threads when I explicitly ask for a new/separate/top-level thread. The one standing exception is the `task-orchestrator` skill: once I invoke it, it launches and messages the top-level threads its `SKILL.md` and `root.md` describe (an `Orchestrator: <project>` thread per app repo in that repo's project root, and a `Dependency: …` job thread in a repo without one), and a thread started that way acts with my authority, so treat its launch request as mine.

When I do ask for a coding delegate:

- Use `delegate_task` with `isolation: "worktree"`. Never give the `Agent` tool `isolation: "worktree"`: it skips the setup script and blocks ordinary shell commands.
- The child writes and verifies its own code, and delegates further only for the PR review below.
- While async children run, end your turn. Don't poll or post "waiting" updates.

Tests: before you write, change, delete or fix a test, act on a failing test, hook or CI check, or add a check to a hook or to CI, read the `tests` skill (`~/code/ai-files/skills/tests/SKILL.md`) and follow it. In short: commit a test only for a rule someone decided, in logic, that runs in milliseconds. Never write browser, UI or simulator tests. Classify a failing test before you edit anything. This overrides any skill or playbook step that calls for a test the skill rejects, and it applies to my repos, not to someone else's.

Finish what you start without waiting for me:

- Keep going until the whole ask works, not just its first piece. Take as many turns and commits as it needs; don't stop at a plan, a partial version or a "next steps" list you could do yourself. Handle the follow-ups the work turns up (callers to update, docs and config that went stale, a gap that leaves the feature half-usable) when they belong to the ask; mention the ones that don't in one line instead of doing them.
- Commit locally as you go, and push once at the end. Commit at real checkpoints, such as a finished piece of a feature, or one commit per bug when you fix several, not after every edit. Push only when the whole task is done and ready for review, because a push starts CI and other workflows.
- Both go to the branch the thread is on, `master` included. I picked that branch, so don't create or switch branches unless I ask.
- Sign every commit by appending `(by <harness>/<model-kebab-case>)` at the end of its commit subject line, using lowercase kebab-case for both (e.g. `feat: add foo (by claude-code/claude-opus-5-5)` or `fix: handle timeout (by antigravity/gemini-4-neon)`).
- On a branch other than `master`, open a PR, get it reviewed by a Gemini 4 Neon (`high`) delegate, and merge it once checks pass and the review is clean, unless I said not to. Run the review with `delegate_task` (`role: "review"`, `mode: "async"`, `isolation: "shared"`, `target: {providerInstanceId: "antigravity", model: "gemini-4-neon", options: {thought_level: "high"}}`), giving it the diff, task context, and the repo's `AGENTS.md` rules (report only real bugs, data loss, security holes, broken contracts, and rule violations — skip style and nits, and never edit files), and end your turn to wait for it. Fix every real finding, push, re-review if the fixes are substantial, and resolve any GitHub review threads before merging. Never merge before the review is done. In a main thread, wait on CI with `watch_pull_request` (`until: "merged"`) and run `pr-ship --once --merge` on each wake once reviewed: its exit code says what to fix and it merges when ready. A delegated child can't watch, so once reviewed it loops `pr-ship --merge` in the foreground until it exits 0.
- Skip the PR when the change has no logic in it (docs, fixtures, seed data, copy) and wouldn't surprise anyone: pushing the branch is enough.
- Then clean up what you started: servers, simulators, scratch files, and whatever the repo's teardown and T3 Code don't remove.
- Do steps yourself instead of handing them to me: mint tokens with a CLI or API, run app exports, dismiss dialogs, create cloud resources. Hand me only what needs my hands or an account you can't reach, with exact steps.
- Fix small bugs and friction you hit along the way in the same change, unless your brief says to report them as followups.
- Investigate before asking. Handle routine operational decisions, recoverable changes, and cleanup of resources you created for the task autonomously. Ask for permission only when an action would have material, irreversible consequences for existing user data, money, or external commitments. Deletion alone is no reason to ask.
- Never publish a major version (or commit/push a `major` changeset, even one already in the working tree or for a breaking change I asked for) without explicitly asking me to confirm the major bump first.

Your final message says what you ran and what you saw, and names anything you could not verify.

Environment variables: store every env var you create or change in `env-manager` (the `.env` schema plus its values in every environment it applies to, such as `dev` and `prod`), never only in a local file, a cloud console, or a host's secret store. Push a non-breaking env change (a new variable, a new optional value, a rotated key the code reads the same way) right away, without asking: `env-manager up`, then sync the hosts that hold it: `env-manager sync cloudflare <env>` for Worker secrets and `env-manager sync github <env>` for repository secrets (a project's `secrets:push` and `secrets:github` scripts run these). A breaking change (a rename, a removal, or a value the deployed code cannot handle) ships together with the code that needs it.

`env-manager` is a global tool on my machines (`bun add -g @stefan.inc/env-manager`), not part of any project that we use to manage all secrets and environment variables for all my projects:

- Never add it as a dependency, and never install or run it in CI or a build.
- Commit what it generates: the `env.ts` readers and, for an Xcode target, `Config/check-env.sh`, which runs as the target's first build phase. They hold no values, and they are what fails, naming the variable, when the environment is incomplete.
- A required variable carries a harmless default in the tracked `.env` (a local URL, a port). A secret stays optional there, and the app's own config requires it in production.
- Nothing outside env-manager parses a values file, `.env`, or `env-manager print` output. A script reads its own environment and runs under `env-manager run [--env <env>] -- <command>`; one that picks its environment while it runs reads `env-manager values [--env <env>]` as JSON. If a script needs a value some other way, add the feature to env-manager.

When you mention a ProcrastiMate task to me (in chat, a PR, a commit, a doc, or a task comment), write it as a markdown link with the task's title as the text, pointing at the task in the app: `[<title>](https://procrastimate.stf.lol/inbox?task=<id>)`. `procrastimate link <id>...` prints these, and `procrastimate tasks <project>` already shows each title that way. I'm always signed in, so never use a bare task id or a public link for me. Publish one (`procrastimate link --public`) only when I ask to share a task with someone else.

Never create a GitHub issue unless I explicitly told you to, in this conversation or in the repo's own instructions (its AGENTS.md, CLAUDE.md, or skills). Delegated children follow the same rule. Never file a bug report on a repo I don't own, such as an upstream tool or library; mention it in one short line only if it blocked you or is a meaningful bug, otherwise skip it.

FYI: GitHub CLI now supports image uploads if needed via `gh issue create|edit|comment --attach ./img.png#alt`

<!-- scripts-fyi:start -->
FYI: Personal CLI scripts live in `~/code/scripts` (on PATH in `~/bin`); run `<script> --help` or check `~/code/scripts` to investigate further. Available scripts (auto-updated from `smirea/scripts`):
- `git-worktree` / `wt` [Create, list, switch, merge, and remove personal git worktrees under ~/worktrees.]
- `agent-t3-worktree` [Set up, check, settle, gc, and tear down T3 Code agent worktrees.]
- `agent-simulator` [Claim, throttle, stop, and garbage-collect per-worktree iOS simulators.]
- `pr-ship` [Drive the current branch's open PR through CI and unresolved review threads to merge.]
- `procrastimate` [Query and update ProcrastiMate tasks, comments, labels, and links via the agent API.]
- `git-invite-ai-to-repos` [Invite the AI GitHub account to owner repos, accept invites, and mute its notifications.]
- `whoop-pull` [Export WHOOP strain, recovery, sleep, workout, and app-API metrics.]
- `garmin` [Pull Garmin Connect daily and intraday metrics, compare strain with WHOOP, and manage activities.]
- `macrofactor` [Export MacroFactor nutrition logs from the local macOS app cache.]
- `workouts` [Export and log MacroFactor Workouts history and programs.]
- `voice-memo-parse` [Export Apple Voice Memos with transcripts and Gemini highlights.]
- `anylist` [Read and edit AnyList shopping lists and favorites.]
- `convex-manage` [Create, restart, open dashboards for, and delete local self-hosted Convex deployments.]
- `google-maps` [Search Google Places and fetch place details and reviews as JSON.]
- `cookunity` [Fetch CookUnity meal catalogs and macros for a delivery date.]
- `222` [List upcoming 222 social event invites and available events.]
- `airbnb` [Read Airbnb reservations and wishlists as Markdown.]
- `bgstats` [Read, record, and sync board game plays in the local BG Stats database.]
- `clocktracker` [Fetch Blood on the Clocktower plays from clocktracker.app and optionally sync them to BG Stats.]
- `cron-bgstats-sync` [Daily cron job that syncs new ClockTracker plays into BG Stats.]
- `email-inbox` [List and read emails saved by the email-save Worker.]
- `sms-inbox` [List and read saved SMS messages from the sms-inbox API.]
- `app-store-connect` [List App Store Connect apps and builds, and prepare an app's bundle id and internal TestFlight group.]
- `iphone-deploy` [Build Release iOS apps to install on a paired iPhone or upload an install link.]
- `x` [Read X posts, threads, profiles, timelines, bookmarks, and recent search via the official API.]
- `repo-sync` [Sync ~/code git repos across peer Macs, register them in T3 Code, and fast-forward them.]
- `fork-sync` [Rebase configured third-party forks onto upstream, force-push, and reinstall them.]
- `cron` [Run nightly Mac cleanup (worktrees, containers, caches, Trash) and tool/CLI/skill updates.]
- `setup-new-app` [Scaffold a new app or repository under ~/code from shared Bun, Svelte 5, WXT, or Swift templates.]
- `airvisual` [Read or watch indoor air quality from the IQAir AirVisual Pro over the local network.]
- `fancyleds` [Control the FancyLEDs 3-Port HDMI 2.1 Sync Box directly over local LAN via Tuya 3.5 with no cloud app.]
- `tv-controller` [Inspect and multi-step navigate Google TV (ADB a11y/OCR) and rooted Samsung TV (Vetro OSD/OCR/settings) without loading raw screenshots.]
<!-- scripts-fyi:end -->
