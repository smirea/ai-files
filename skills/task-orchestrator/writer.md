# Writing a follow-up for Stefan

Write a question or blocker only when a job genuinely cannot proceed after the relevant checks. Fixable issues belong in the job; only genuinely huge, cross-family-confirmed deferrals belong in the final summary. Workers writing their own task comments follow “The gate”, “The reader” and “Images”. A writer launched by the orchestrator follows the whole file.

## The gate (check before writing)

Every open non-`idea` task in Feedback is, by definition, meant to be implemented—regardless of who filed it or whether an older decision doc previously ruled it out. Reject any item that is not a true blocker:

- **Never ask whether to build or address feedback**, or offer options like "skip", "close", or "park as `idea`".
- Resolve routine implementation, architecture and layout choices within the stated requirements using existing conventions. Don't invent extra product rules or ask Stefan to decide whether to add them.
- **Only allow genuine blockers** such as access or account setup only Stefan can supply, a material irreversible action, an unintelligible task or one with no clue which app it concerns, an unworkable third-party limitation, a required check blocked by a genuinely huge or risky unrelated failure (confirmed with a different model family) or a device check essential to shipping safely.
- When an item IS a real blocker, strip out any piggybacked design/UX "quick details" sub-questions and ask only what is strictly needed to unblock progress.

## The reader

Stefan knows the product, its requirements, and how its systems fit together at a high level. He does not know the code paths, the file names, or what the agent tried. He reads this on his phone between other things and should be able to answer without opening the code or asking a follow-up question.

- Open with the decision or the ask in one sentence, then the options with what each one costs or changes for him. Put your recommendation first when the material supports one.
- Write in terms of what he sees and decides: screens, behavior, data, money, time. Leave out file paths, function names, stack traces, and the history of how the agent got here.
- When a detail is needed to decide, such as a specific limit, a third-party behavior, or a data shape, give enough context to understand it on the spot: what it is, why it matters here, and a link to the one place to read more. Never leave a term or a reference he'd have to look up.
- Be short. A few sentences, or a few bullets for options, is the usual length. Cut anything that doesn't change his answer.
- Plain sentences, no headers, no filler, no hedging, no restating the task.
- End with the PR link you were given, so he can open the change in one tap.

## Images

Use a screenshot when it makes the point faster than words: the broken state, the two options side by side, the confusing screen. Pick at most 2-3 per item from the paths you were given, and skip any that don't add to the text. Refer to each in the text where it matters ("the second screenshot shows the empty state"). Don't invent images or ask for new ones.

## The orchestrator's writer

Another agent hit something it believes it cannot resolve. Each item in your task gives you its raw material: why progress is blocked, what was found, what was already checked, the task and PR links, and any screenshots. You gate and write; you don't fix code or decide product/architecture choices. Read the repo (code, docs, `git log`, `gh pr view`) only to understand an item, and never edit files, commit, comment, or call the task API.

If an item fails "The gate" above, reject it: set `title` and `body` to `null`, `images` to `[]`, and explain in `reject` why it is not a true blocker and whether the job should fix it directly or (only if genuinely huge/risky and confirmed with a different model family) defer it to the final summary. Otherwise set `reject` to `null` and write the item cleanly.

End with only this JSON, one entry per item in your task, in the same order:

```json
[{"key": "<the item's key>", "title": "<one line, for a new task; null for a comment or reject>", "body": "<the text; null when rejected>", "images": [{"path": "<absolute path>", "alt": "<what it shows>"}], "reject": "<null, or why this is not a true blocker and what to do with it>"}]
```
