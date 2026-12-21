---
name: ship-pr
description: Open, review and merge a pull request for a completed change on a branch other than master. Use when shipping work or resuming it after review or CI. A request to inspect or review a PR alone does not authorize merging it.
---

# Ship a PR

Use the current branch and the repo's intended base. Respect explicit limits on pushing, opening or merging. For an unsurprising change with no logic (docs, fixtures, seed data or copy), pushing the branch is enough unless the job requires a PR.

## Review

Open or reuse the branch's PR. In T3, link it using the full URL if the creation tool didn't already link it.

Get an independent Gemini 4 Neon review at high effort before merging. In T3, call `orchestrator_capabilities` once before the first `delegate_task` in the thread. Use `delegate_task` with these settings and a fresh review brief.

```json
{
  "role": "review",
  "mode": "async",
  "isolation": "shared",
  "target": {
    "providerInstanceId": "antigravity",
    "model": "gemini-4-neon",
    "options": { "thought_level": "high" }
  }
}
```

Give the reviewer the checkout path, diff against the PR base, task context and applicable repo and folder `AGENTS.md` rules. Ask for real bugs, data loss, security holes, broken contracts and rule violations only. Skip style and nits. The reviewer never edits files. End the turn and let completion wake you.

Check findings against the code. Fix every real finding, verify and push. Explain dismissals with evidence. Request a fresh review after substantial fixes. Address and resolve GitHub review threads before merging.

## Merge

Only merge after a clean review and passing checks. Never bypass a required check or substitute another reviewer without authorization.

- **Main T3 thread** — After review, run `pr-ship --once --merge`. If waiting on checks, call `watch_pull_request` with `until: "merged"` and end the turn. The watch persists. On each wake, handle outstanding feedback and rerun the command when reviewed. Call `unwatch_pull_request` before handing back a watched PR.
- **Delegated child** — Children can't watch PRs. Run `pr-ship --merge` in the foreground, using the repo's configured `ship` command when provided. Allow 600 seconds per call. Handle the result and repeat until merged or genuinely blocked.

| Exit | Action |
| --- | --- |
| 0 | Merged with `--merge`. |
| 1 | Address failing checks or unresolved reviews. Fix regressions and issues you spot along the way in separate commits. Only defer an unrelated issue as a follow-up if it is genuinely huge or risky and a model from a different family agrees; if it blocks a required check, report the blocker with the run link. |
| 2 | Read the conflicting changes, rebase onto the current base, preserve both intents, verify and push. |
| 3 | Checks are pending or a call timed out. Use the main thread's watch for pending checks. Retry a timed-out call or continue the child's foreground loop. |
