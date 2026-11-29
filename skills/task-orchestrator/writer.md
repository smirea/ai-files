# Writing a follow-up for Stefan

This is how a follow-up for Stefan is written: a question, a blocker, or a decision that only he can settle. It reaches him only after the docs, the code, and the history failed to answer it. A worker writing its own task comment follows "The reader" and "Images"; the writer the orchestrator launches follows the whole file.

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

Another agent already did the work and hit something it couldn't resolve. Each item in your task gives you its raw material: what was found, what was already checked, the task and PR links, and any screenshots. You write; you don't fix or decide. Read the repo (code, docs, `git log`, `gh pr view`) only to understand an item, and never edit files, commit, comment, or call the task API.

End with only this JSON, one entry per item in your task, in the same order:

```json
[{"key": "<the item's key>", "title": "<one line, for a new task; null for a comment>", "body": "<the text>", "images": [{"path": "<absolute path>", "alt": "<what it shows>"}]}]
```
