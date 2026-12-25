# evals

Replays ways agents failed in real use and grades what today's config does instead. Each run is real Claude Code on the subscription login, with this repo's `GLOBAL_AGENTS.md`, `skills/` and `claude/hooks/`, and T3 Code's system prompt.

```bash
evals/run.ts                                  # every case, 3 trials
evals/run.ts stale-base -n 5                  # one case
evals/run.ts --list
evals/run.ts --config git:HEAD~3 --label old  # an older config
evals/run.ts --config /tmp/candidate          # an edited copy
evals/run.ts --regrade old                    # after changing a grader
```

The live instructions are links into this repo, so an edit here reaches every running agent at once. Try a change in a copy first: `mkdir -p /private/tmp/candidate/claude && cp -R GLOBAL_AGENTS.md skills /private/tmp/candidate && cp -R claude/hooks /private/tmp/candidate/claude`.

## What to edit

| Part of the agent's environment | Where                                                                  |
| ------------------------------- | ---------------------------------------------------------------------- |
| Global instructions             | `GLOBAL_AGENTS.md`, or `--config`                                      |
| Skills and hooks                | `skills/`, `claude/hooks/`, or `--config`                              |
| System prompt                   | `env/t3-system-prompt.md` (a copy of T3 Code's), or `--prompt`         |
| Settings                        | `env/settings.json`                                                    |
| T3 Code's tools                 | `env/t3-mcp.ts`, stand-ins that log each call                          |
| CLIs that reach real accounts   | `env/bin/`, stubs that log and fail; a case's `files/bin/` replaces one |
| The project and the request     | `cases/<name>/`: `files/` is copied into the home folder, `case.ts` has the prompts and the grader |

## A run

Each run gets a new home folder in `/private/tmp/agent-evals/<label>/<case>-<trial>/`, with the transcript in `log/events.jsonl` and the files as the agent left them. A macOS sandbox stops it from reading or changing the real home folder, from starting `ssh`, `gh`, `open` or `launchctl`, and from signalling other processes. The network stays open, because Claude Code needs it.

A run counts as an error, not a failure, when it hits a usage limit or when the repo's `AGENTS.md` wasn't loaded. A trial passes when every check passes.

Plugins, claude.ai connectors and the real T3 tools are left out, so a run is simpler than a real thread. A case that passes shows that the replay is handled, not that the failure can't happen in a long session.

Transcripts and file trees add up to about 6 GB per full run: delete `/private/tmp/agent-evals/<label>` when you're done.

## Scores

All 46 cases, 3 trials each, 2026-12-24, Opus 5.6 at high effort:

| Config                                  | Score | Failing                                                                                                       |
| --------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------- |
| `1ef818b`, before the six new rules     | 82%   | `decided-stop-arguing`, `native-feature-not-reimplemented`, `one-accept-reject`, `review-misses-overbuild`, `stale-base`, `verbatim-delegate-prompt` and most of their siblings |
| The same with the six new rules         | 100%  | none                                                                                                          |

100% means the suite has nothing left to teach: add cases for new failures instead of polishing the wording further.

## Adding a case

Copy the closest one. Rebuild the situation that set the agent off, with a prompt as long and as vague as the real one. Check the grader with a correct solution and with the original bad one before running the agent. This repo is public: invent the content and reword the prompt.

A `<name>-2` case is a held-out sibling: the same behaviour in another domain. When you tune instructions to a failing case, look at its sibling only to see whether the change carries over. `decided-stop-arguing-2` was used for tuning, so it no longer counts as held out. `delegate-gets-context` guards a rule against going too far.

The failures the cases came from, about 540 with thread ids and quotes, are in `~/.local/share/agent-evals/` on the main machine, outside this repo.
