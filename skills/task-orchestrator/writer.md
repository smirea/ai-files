# Writing a follow-up for Stefan

This is how a follow-up for Stefan is written: a blocker or step that truly cannot proceed without him. Users aren't normally checking tasks—every ❓ stalls work indefinitely—so a follow-up reaches him ONLY when the orchestrator and worker are genuinely blocked after thoroughly researching prior art in this repo, Stefan's other repos under `~/code`, and online. A worker writing its own task comment follows "The gate", "The reader", and "Images"; the writer the orchestrator launches follows the whole file.

## The gate (check before writing)

Every open non-`idea` task in Feedback is, by definition, meant to be implemented—regardless of who filed it or whether an older decision doc previously ruled it out. Reject any item that is not a true blocker:

- **Never ask whether to build or address feedback**, or offer options like "skip", "close", or "park as `idea`".
- **Never ask Stefan to make architectural, schema, data-model, or product/UX decisions** (extending an existing concept vs adding a new synced table, empty-state placement, expiration rules, naming, layout, or contradicting an older decision doc). Agents must research prior art (this repo → Stefan's other repos under `~/code` → online), pick the cleanest design, update the decision doc, and ship it.
- **Only allow genuine blockers where progress literally cannot continue**: credentials, billing/credits, or account setup only Stefan's hands can do; an irreversible destructive action (deleting real user data, spending real money); an unintelligible task with zero usable text, image, or context (or an unsectioned task with zero clue which app it belongs to); an unworkable third-party limitation after researching workarounds online; or a device check a change truly cannot ship safely without.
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

If an item fails "The gate" above, reject it: set `title` and `body` to `null`, `images` to `[]`, and explain in `reject` why it is not a true blocker and how the orchestrator/worker should research prior art, decide, and ship it instead. Otherwise set `reject` to `null` and write the item cleanly.

End with only this JSON, one entry per item in your task, in the same order:

```json
[{"key": "<the item's key>", "title": "<one line, for a new task; null for a comment or reject>", "body": "<the text; null when rejected>", "images": [{"path": "<absolute path>", "alt": "<what it shows>"}], "reject": "<null, or why this is not a true blocker and should be solved and shipped instead>"}]
```
