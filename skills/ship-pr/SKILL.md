---
name: ship-pr
description: Open, review and merge a pull request for a completed change on a branch other than master. Use when shipping work or resuming it after review or CI. A request to inspect or review a PR alone does not authorize merging it.
---

# Ship a PR

Use the current branch and the repo's intended base. Respect explicit limits on pushing, opening or merging. For an unsurprising change with no logic (docs, fixtures, seed data or copy), pushing the branch is enough unless the job requires a PR.

## Open & Describe the PR

Before pushing a PR for review or marking a draft PR ready for review, fetch and rebase onto the latest base branch (`origin/<base>`, typically `origin/master`), resolve any conflicts while preserving both intents, and re-verify. Ready-for-review PRs must enter review up to date with the base branch so the first round of feedback isn't wasted on merge conflicts.

Structure the top of the PR description into two separate sections (if another workflow requires a `# Tasks being addressed` header first, put these two sections right after it):

1. **`## User Request`** — Paste the actual triggering user prompt(s), task text, or follow-up clarifications **verbatim**, with no interpretation, paraphrasing, expansion, or commentary. When the triggering request or feedback includes images (such as screenshots from a ProcrastiMate task or user messages), attach them directly here (`gh pr create --attach` or `gh pr edit --attach`, referencing each attached file path inline).
2. **`## Goals & Context`** — Follow with your inferred goals, why the change is needed, key constraints, relevant background/context, and any notable tradeoffs. Keep this strictly separate from `## User Request` so readers and GitHub's reviewer can compare what was actually asked against what was inferred and built, rather than a file-by-file changelog.
<!-- Recorded by antigravity/gemini-4-neon (xhigh) at the user's request. Bundling the user's prompt with agent commentary caused reviewers to treat agent-invented scope as requirements; separating the verbatim request from inferred goals/context lets reviewers catch over-engineering and scope creep against the real ask, while preserving attached screenshots from feedback sources like ProcrastiMate. -->

Push the rebased branch (`--force-with-lease` if already pushed) and open, update, or mark ready its PR. In T3, link the PR using its full URL if the creation tool didn't already link it.

## Review

Reviews run automatically on GitHub (`stefan-ai-reviewer`) whenever a PR is opened, pushed to, or commented on. Do not spawn a local review subagent.

When GitHub review feedback arrives (high-level approach findings in the review body or inline review threads):

- Check every finding against the PR's intention and the code. If a high-level finding shows a simpler design or code that shouldn't exist, simplify or rework the approach rather than polishing code that shouldn't be there.
- Fix every real finding, verify, and push so GitHub's reviewer re-reviews the updated commit.
- If you disagree with a finding, reply on GitHub with concrete evidence so `stefan-ai-reviewer` can re-evaluate.
- Resolve addressed inline review threads before merging.

## Merge

Only merge after a clean GitHub review (approved, with no unresolved threads or unaddressed changes requested) and passing checks. Never bypass a required check.

- **Main T3 thread** — Run `pr-ship --once --merge`. If waiting on checks or the GitHub review (exit 3), call `watch_pull_request` with `until: "merged"` and end the turn. The watch persists. On each wake, handle outstanding feedback or failures and rerun `pr-ship --once --merge`. Call `unwatch_pull_request` before handing back a watched PR.
- **Delegated child** — Children can't watch PRs. Run `pr-ship --merge` in the foreground, using the repo's configured `ship` command when provided. Allow 600 seconds per call. Handle the result and repeat until merged or genuinely blocked.

| Exit | Action |
| --- | --- |
| 0 | Merged with `--merge`. |
| 1 | Address failing checks, unresolved review threads, or unaddressed `CHANGES_REQUESTED` feedback. Fix regressions and issues you spot along the way in separate commits. Only defer an unrelated issue as a follow-up if it is genuinely huge or risky and a model from a different family agrees; if it blocks a required check, report the blocker with the run link. |
| 2 | Read the conflicting changes, rebase onto the current base, preserve both intents, verify and push. |
| 3 | Checks or the GitHub review are still pending, or a call timed out. Use the main thread's watch for pending checks/reviews. Retry a timed-out call or continue the child's foreground loop. |
