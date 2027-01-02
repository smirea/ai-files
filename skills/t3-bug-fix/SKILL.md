---
name: t3-bug-fix
description: Report and fix a T3 Code bug upstream. Reproduce it on the latest nightly in a fresh clone, check GitHub for prior art, build the minimal root-cause fix as a draft PR on the user's fork, get it reviewed, then file the upstream issue and open the upstream PR back to back, and end with a visual report. Run only when the user invokes it with a bug description.
disable-model-invocation: true
argument-hint: "<bug description>"
---

Bug: $ARGUMENTS

If the harness didn't fill that in, the description is the rest of the user's message. If there is none, stop and ask for one. Right away, rename this thread to `T3 Bugfix: <short summary>` with `t3_thread_update` (`action: 'rename'`, no `threadId`).

**Why this order matters:** Upstream runs an automated "factory" agent on a Linux VM that picks up new issues and PRs within minutes, reproduces on base, proves the fix on head, and merges. Opening an issue early gets raced by a maintainer PR; opening a PR without reproducible proof gets stalled or closed. Therefore:

1. Finish, prove, and review the fix on the fork before posting anything upstream.
2. File the upstream PR, and the issue when one is needed (Step 4.4), back to back in the same minute.
3. Reduce the repro so the factory's Linux VM can run it when possible, and test every open PR on the bug's code path before writing code.

## Links

- Upstream: [pingdotgg/t3code](https://github.com/pingdotgg/t3code) (`main`). Fork: [smirea/t3code](https://github.com/smirea/t3code). Local reference checkout: `~/code/t3code` (`origin` = fork, `upstream` = upstream). Never work in it; it is someone else's branch.
- Rules: [CONTRIBUTING.md](https://github.com/pingdotgg/t3code/blob/main/CONTRIBUTING.md), [AGENTS.md](https://github.com/pingdotgg/t3code/blob/main/AGENTS.md), [development runbook](https://github.com/pingdotgg/t3code/blob/main/docs/operations/00_development.md), [testing and scenarios](https://github.com/pingdotgg/t3code/blob/main/docs/internals/15_testing.md). Re-read them from the clone each run; they change often.
- Templates: [bug report form](https://github.com/pingdotgg/t3code/blob/main/.github/ISSUE_TEMPLATE/bug_report.yml), [PR template](https://github.com/pingdotgg/t3code/blob/main/.github/pull_request_template.md).
- Nightlies: [releases](https://github.com/pingdotgg/t3code/releases), tagged `v<version>-nightly.<date>.<n>`.
- Repo skills for driving the app: [test-t3-app](https://github.com/pingdotgg/t3code/blob/main/.agents/skills/test-t3-app/SKILL.md) (web and desktop), [test-t3-mobile](https://github.com/pingdotgg/t3code/blob/main/.agents/skills/test-t3-mobile/SKILL.md).

## Attribution

Every PR body (fork draft and upstream PR) opens with this block (issues and comments don't carry it):

```
> [!NOTE]
> <model name> writing on behalf of Stefan.
```

## 1. Triage and reproduce on the latest nightly

1. **Pre-flight checks:**
   - Check open upstream PRs: `gh pr list -R pingdotgg/t3code --author @me --state open --json number,title,createdAt,labels`. The limit is 3. At 3, ask the user via `AskUserQuestion` whether to prepare the fix on the fork and hold filing until a slot frees. If any open PR has sat in `takeover:needs-julius` for more than 3 days, mention it and offer to close it to free the slot.
   - Trash any stale `~/code/t3code-bugs/<dir>` whose upstream PR has merged or closed (`gh pr list -R pingdotgg/t3code --head <branch> --state all`), after confirming it has no uncommitted or unpushed work.
   - Pick a short kebab-case `<slug>` and find the newest nightly tag:
     ```
     gh release list -R pingdotgg/t3code --limit 20 --json tagName --jq '[.[] | select(.tagName | test("-nightly\\."))][0].tagName'
     ```

2. **Quick local triage before cloning (when diagnosing a live thread or state bug):**
   - If you already know the error or symptom, run the Step 2 prior-art search before cloning.
   - Inspect live state first where relevant: T3 tools (`t3_thread_read`, `t3_thread_list`, `t3_project_list`, `t3_environment_links`), `~/.t3/userdata/settings.json`, per-thread provider logs (`~/.t3/userdata/logs/provider/events.<threadId>.log`), and `server.trace.ndjson*`.
   - If you need SQLite state (`~/.t3/userdata/statev2.sqlite` or a provider session DB), never open it in place—copy it out via `sqlite3 "file:<db>?mode=ro" ".backup <scratchpad>/x.db"` and trash the copy when done.

3. **Create an isolated clone** in `~/code/t3code-bugs/<slug>` with zero shared state, ports, env, or credentials:
   ```
   D=~/code/t3code-bugs/<slug>
   I=~/code/ai-files/skills/t3-bug-fix/scripts/isolated.ts
   git clone --reference-if-able ~/code/t3code --dissociate git@github.com:smirea/t3code.git $D
   git -C $D remote add upstream git@github.com:pingdotgg/t3code.git
   git -C $D config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
   git -C $D fetch upstream main --tags
   git -C $D switch --detach <nightly-tag>
   $I $D vp i --frozen-lockfile
   $I $D node scripts/dev-runner.ts dev --dry-run
   ```
   - Run every non-git command in the clone through `$I $D` (`scripts/isolated.ts --help` for details). The dry run's `[dev-runner]` line must print `baseDir=<clone>/.t3` and `t3-bug-fix-<slug>`; if not, stop. Pass `dev-runner` flags directly (not through `vp run dev --`).
   - Never run `scripts/setup-worktree.ts`, never add the clone as a T3 project, and never drive it with the live `t3` CLI or T3 thread tools—use `$I $D node apps/server/src/bin.ts ... --base-dir $D/.t3`.
   - Read the clone's `AGENTS.md` now and follow it (never touch `~/.t3/userdata`, never kill processes by pattern).

4. **Reproduce in the real client** so the exact same repro can re-run on the fix in Step 3:
   - **Web bugs:** write a scenario first (`scripts/scenarios/<slug>.e2e.ts`) per `docs/internals/15_testing.md#scenarios` and run it with `$I $D vp run scenarios --target web scenarios/<slug>.e2e.ts`. Start from the exact user entry point named in the report.
     - Use `Replay (dev)` (`apps/server/scripts/dev-replay-agent.ts`) or a local ACP stub script instead of paid models.
     - For time-based or race bugs, use deterministic triggers configurable via `T3_SCENARIO_INHERIT_ENV` (e.g., clock offset or slow-hook config) rather than sleeping or mocking the failure.
   - **Desktop, mobile, server-only, or real-data bugs:** run `$I $D node scripts/dev-runner.ts dev:desktop` or `dev` as a background task with the longest timeout (stop it via the harness task stop).
     - Seed real data if needed with `$I $D node apps/server/scripts/migrate-dev-db.ts --base-dir $D/.t3` and configure required providers in `$D/.t3/userdata/settings.json`.
     - For server-only bugs, `$D/.t3/userdata/logs/server.trace.ndjson` captures `Effect.fn` spans.
     - Open the printed `pairingUrl` via T3 preview tools (`test-t3-app` / `test-t3-mobile`), or take captures with the clone's headless `playwright-core` + `bin.ts pair --base-dir $D/.t3` if the preview panel is hidden. Copy any saved captures from `~/.t3/userdata/browser-artifacts` into the scratchpad and leave originals alone.

5. **Check `upstream/main`:** inspect `git log <nightly-tag>..upstream/main` and test on `main` if anything looks related. If already fixed on `main`, stop. If the bug does not reproduce at all, stop, report what you tried, and ask the user for missing steps.

6. **Reduce the repro and check factory VM coverage:**
   - Strip the repro to the minimum required. The factory runs on a headless Linux VM (Xvfb, D-Bus, unlocked keyring, headless Chromium, `Replay (dev)`, API-key mode) with no personal provider/Google accounts. Check whether Linux, web, or signed-out mode reproduces it (use a linked `agentvm` via `t3_environment_links` if helpful).
   - List anything the VM cannot reproduce (real account state, macOS, physical device). Local stubs do not satisfy factory proof for live account-state bugs; capture real-account base/head evidence while the account is in that state.
   - If the VM cannot verify both base and head on its own, recount open upstream PRs and ask via `AskUserQuestion` (naming what the VM lacks and the open PR slot count out of 3):
     - Fix it and file upstream, and supply the missing evidence ourselves when the factory blocks (Recommended).
     - Fix it on the fork only, without filing upstream.
     - Stop here.
   - If the VM can verify everything, proceed without asking and note that in the final message.

## 2. Search for prior art

Search open and closed issues and PRs with multiple phrasings (symptom, component, error text, file names):

```
gh search issues --repo pingdotgg/t3code --include-prs "<terms>" --limit 30 --json number,title,state,url,isPullRequest,updatedAt
```

- Read every plausible hit, not just titles. Judge open PRs by their **current head diff**, not their body (factory commits can narrow scope).
- If an open issue/PR covers it or a merged PR already fixed it, stop, report the links, and ask the user before posting any public comment with repro evidence.
- **Exception:** if an open contributor PR is stalled in `takeover:blocked` or conflicting because it bundles an unprovable change alongside a standalone VM-provable bug, offer the user a focused split PR covering only the provable bug.

## 3. Fix on the fork as a draft PR

1. **Check intent in parallel:** spawn one async `research` delegate (`delegate_task`, `role: "research"`, `mode: "async"`, `target` `claudeAgent/claude-opus-5-5` with `effort=high`). Give it the user's description, repro steps, observed behavior, clone path (no `$I` needed), and repo links—without biasing it. Ask it to argue both `intended` and `bug` from `docs/user/`, `docs/internals/`, existing tests, `git log`/`git blame`, issues/discussions, and `CONTRIBUTING.md`, returning `bug`, `intended`, or `unclear` with citations. Carry on with the next steps while it runs.

2. **Branch from fresh `main`:**
   ```
   gh repo sync smirea/t3code -b main
   git -C $D fetch origin
   git -C $D switch -c fix/<slug> origin/main
   $I $D vp i --frozen-lockfile
   ```
   Stop and tell the user if the fork's `main` has diverged. Re-sync `smirea/t3code` before every review fix, Step 4 rebase, and babysit fix.

3. **Check open PRs on the bug's code path before writing code:**
   ```
   gh pr list -R pingdotgg/t3code --state open --search "<component> sort:created-desc" --limit 100 \
     --json number,title,author,headRefName,files \
     --jq '.[] | select(any(.files[]; .path | test("<FileA|FileB>"))) | "#\(.number) \(.author.login) \(.headRefName) \(.title)"'
   ```
   Read each diff. For any PR modifying the same function, launch path, or environment (prioritizing maintainer PRs in `.github/TRIAGE_EXEMPTIONS.td` / `factory/...`), fetch `upstream pull/<n>/head` and run the repro on it. If it already fixes the bug, stop and offer to comment with your evidence.

4. **Development ideals (apply while writing and before committing):**
   - **Fix the general rule, not the single input.** Derive the rule from the spec or adjacent code that already handles the concept, and cover every value it applies to.
   - **Keep the diff the size of the bug.** Include every layer the fix genuinely requires (contracts, server, clients, tests) and nothing else: no refactors, cleanups, or second fixes. If the only fix is a new feature or behavior change rather than fixing broken behavior, stop and tell the user.
   - **Cover every route and client sharing the cause.** Check keyboard shortcuts, modifier-clicks, buttons, and web/desktop/mobile. Name any intentionally excluded routes or separate actions in Scope with the reason.
   - **Avoid user-facing copy and doc churn.** Do not edit `docs/user/`, reword UI copy, or add new controls unless unavoidable—quote existing docs as evidence instead. If new copy/controls are required, warn the user before filing that the PR will likely wait on a maintainer.
   - **Use the single source of truth.** Read current state from its owner. When a decision depends on whether a write took effect, verify it still works if the client misses that update and sees a later write first. Never build parallel state mirrors, defensive branches for states the types already rule out or the general path already handles (an empty loop, a no-op default), or speculative matchers for values the SDK/protocol doesn't emit. Keep internal protocol fields required rather than optional with fallback branches.
   - **Preserve behavior for everyone else.** List what the fix changes for users who never hit the bug (side effects, retries, render stability on memoized lists, or cleanup sweeps/grace periods if work is now deferred/queued) and verify those paths in the real app.
   - **Commit a test only if it clears the keep bar in the clone's `docs/internals/15_testing.md`; every kept case must fail on `main`.** Display-only, copy and cosmetic fixes usually ship with zero new tests: record a temporary failing-on-`main` test and the scenario proof in the PR body instead. When a test is kept, write the lowest-layer one that fails on `main` and passes on head; prefer extending an existing test or fixture over adding a heavy new suite. Never export internals or stub runtime globals only so a test can reach them; test through a seam the module already exports, or let the scenario proof cover it. Revert each changed source file in turn (and any review-added guard) and delete every test case, row, or assertion that still passes on `main` (check each row on its own: a suite failing on `main` doesn't mean every row does, and negative "stays unmatched" rows usually pass there) or is already subsumed by another kept case.
   - **Comments only for non-obvious "why".** Never restate what the code or UI does.

5. **Verify and prove:**
   - Follow the clone's `AGENTS.md` "Verifying" section. Run `$I $D vp run check:changed` (keep untracked/temporary files out of `scripts/scenarios/` while it runs).
   - **With a scenario:** commit the fix first, then run `$I $D vp run scenarios:prove scripts/scenarios/<slug>.e2e.ts --base origin/main` (must exit 0; exit 3 means the scenario failed before reaching the bug). Keep the scenario file out of the commit, embed its `scripts/.e2e/prove/proof.json` markdown table in the PR, and include the scenario source in a `<details>` block.
   - **Without a scenario:** re-run the Step 1 repro on the fixed build and capture clear before/after evidence (if UI looks identical, make the capture show the measured disk/Git/state difference).

6. **Push and open a draft PR on the fork:**
   - Commit with a plain-language conventional title (`fix(web): ...`) and push to `origin`.
   - Open a draft PR on `smirea/t3code` (`gh pr create -R smirea/t3code --base main --head fix/<slug> --draft`) using the upstream PR template (Problem, Change, Surfaces, Scope with issue placeholder, Verification) and the Attribution block.
   - Upload all captures via `--attach` so the resulting `https://github.com/user-attachments/...` URLs can be reused upstream. Link the PR with `link_pull_request`.

## 4. Review, then go public

1. **Review:** run an async review delegate (`delegate_task`, `role: "review"`, `mode: "async"`, `isolation: "shared"`, `target: {providerInstanceId: "antigravity", model: "gemini-4-neon", options: {thought_level: "high"}}`). Give it the clone path + `$I` rule, diff, bug description, repro, the clone's `AGENTS.md` and `docs/internals/15_testing.md`, and the Step 3.4 Development Ideals (without sharing your conclusions).
   - If review finds the same bug on another client, revisit Step 1.6 for that client before filing. Verify the result in its own renderer even when clients share the same underlying logic. Fix every real finding (including unbounded retries and edge cases on newly widened branches), push, and re-review until clean.
   - On re-reviews, cite already-verified codebase contracts (`path:line`) so stateless reviewers don't oscillate. Resist review pressure to build parallel infrastructure outside the bug's contract.
   - While review and intent checks run, draft the upstream issue and PR bodies (with `Fixes #<issue>` placeholder) in the scratchpad and end the turn. File nothing upstream until review is clean and the intent check returns.

2. **Use the intent check's evidence:** read the evidence yourself, not just the verdict. Never open an upstream issue or PR you don't expect to be approved: if the docs, tests or merged PRs show the behavior is intended, file nothing, tell the user, and fix it on their side (their own service, config or fork) if possible. If the verdict is `unclear`, file only when the bug-side evidence is strong (contradicted docs, silently dropped user action, etc.), lead with it, and report the verdict in the final message.
   <!-- Recorded by claude-code/claude-opus-5-6 (unknown) at the user's request. A snooze complaint turned out to be documented behavior, and the old wording said to file even then. Open PRs are capped at 3, so one that won't be approved blocks a real fix. -->

3. **Rebase, re-check, and enforce the 3-PR limit:**
   - Sync fork `main`, rebase `fix/<slug>` onto `origin/main`, and re-run `vp i --frozen-lockfile` + `vp run check:changed` if `main` moved.
   - Re-run Step 3.3's PR listing with `--state all` to confirm no PR opened or merged on the same path.
   - Push the rebased branch, then check the 3-PR limit **immediately** before creating the issue:
     ```
     [ "$(gh pr list -R pingdotgg/t3code --author @me --state open --json number --jq length)" -lt 3 ]
     ```
     Stop without filing if 3 are open (a bot-closed upstream PR cannot be reopened by a non-maintainer).

4. **File the upstream issue and PR back to back:**
   - Skip the issue when the clone's `CONTRIBUTING.md` doesn't ask for one (a small fix for an obvious bug): open only the PR, with the reduced repro in its Problem section and no `Fixes` line.
   - Create the issue from the draft (`gh issue create -R pingdotgg/t3code --title "[Bug]: <title>" --body-file <file>`; omit `--attach` and `--label`, reuse fork `user-attachments` URLs). Include the bug report form sections in order: `### Before submitting` (both boxes checked), `### Area`, `### Steps to reproduce`, `### Expected behavior`, `### Actual behavior`, `### Impact`, `### Version or commit` (nightly tag + `main` SHA), `### Environment`, `### Logs or stack traces`, `### Screenshots, recordings, or supporting files`, `### Workaround`. Use the reduced VM-runnable repro, redact secrets and home paths, and don't mention the coming PR.
   - Within the same minute, open the upstream PR ready for review: `gh pr create -R pingdotgg/t3code --base main --head smirea:fix/<slug>`. Split Verification into what a Linux VM can re-run vs. what needs extra environment (provide real-client evidence, not just server traces).
   - Close the fork draft PR with a comment linking the upstream PR. Call `link_pull_request` on the upstream PR, `link_issue` on the issue, and `unlink_pull_request` on the fork draft.

5. **Babysit upstream:** call `watch_pull_request` on the upstream PR and end the turn.
   - Always `git fetch` and integrate remote commits before pushing (maintainers and the factory push/merge to the branch); never force-push.
   - **`takeover:in-progress`:** factory owns the branch—do not push or reply to bot reviews; keep watching.
   - **`takeover:ready`:** merging imminently—no push or reply needed.
   - **`takeover:blocked`:**
     - `cannot-prove`: re-run Step 3.3 (`--state all`) first to check if a maintainer PR already fixes it; otherwise reply once with the exact missing evidence.
     - `stopped-not-proven`: stop watching, report the stop comment, and offer to close the PR to free the slot.
   - **`takeover:needs-julius`:** parked in maintainer backlog—reply once if intent was questioned, never ping repeatedly, never close unilaterally. Note it as parked in the final message; if parked >3 days, offer to close it.
   - **Bot reviews (Codex, Macroscope, CodeRabbit):** verify against source, fix real in-scope findings (for a regression the PR introduced, find an input variant that also fails on `main` and add it as a row to the kept test), reply with evidence to false positives or Macroscope's "Needs Human Approval." For real pre-existing out-of-scope findings, explain why they're out of scope, resolve the thread, and offer the user a separate issue. Don't wait on approval-held fork workflows, Codex re-reviews/usage-limit errors, or silent CodeRabbit.
   - **Modify/delete conflict:** if `main` replaced or deleted the underlying code, verify whether the bug still exists before resolving; if obsolete, ask the user to close the PR and issue.
   - If the clone was removed while the PR is open, recreate it via Step 1.3 and `git -C $D switch fix/<slug>`.
   - Unwatch (`unwatch_pull_request`) only once the PR merges/closes, or the factory finishes (`takeover:needs-julius` or idle with nothing pending) and `gh pr checks` confirms non-held checks have settled.

## 5. Visual report

Write a one-screen HTML summary and display it with `html_preview` and `html_render`: the bug in one sentence, side-by-side before/after captures, root cause, fix summary (files touched, tests added, routes/clients covered), and the issue/PR links.

## 6. Optional retrospective

Use judgment. Skip this step unless a review, maintainer edit or user correction reveals a recurring gap in the review process or development ideals. A routine fix needs no retrospective or statement that nothing changed.

When there is a useful lesson, check the relevant feedback and diff. Prefer tightening an existing rule. Leave the skill unchanged if the lesson is already covered, specific to one bug or speculative. Keep PR details, one-off workarounds and incident history out of the skill.

If a change is warranted, edit `~/code/ai-files/skills/t3-bug-fix/SKILL.md`, commit it to `master` with the usual attribution, push, and briefly explain what changed.

## Cleanup

Stop any background dev server via the harness task stop and verify its ports are free (`lsof -nP -iTCP:<port> -sTCP:LISTEN`). Keep `~/code/t3code-bugs/<slug>` while the upstream PR is open; trash it immediately once merged or closed (after checking for uncommitted/unpushed work). Trash scratchpad copies of captures after upload and close any preview tabs you opened.
