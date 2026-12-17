---
name: t3-grill
description: Stress-test a plan, decision, or idea using T3 Code's choice cards, mid-turn messages, inline visuals, and async research. Use when the user wants to stress-test their thinking, invokes /t3-grill, or uses any 'grill' trigger phrases.
argument-hint: "[plan, decision, or idea]"
---

Stress-test the plan with the user. Map decisions that materially affect the product, architecture or user experience as a **design tree**. Leave routine implementation details to the implementer.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask *now* without guessing at answers you haven't heard yet. Ask the whole frontier in one round, giving your recommended answer for each, then wait for the user's answers before the next round.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a *later* round, not this one.

## Asking a round in T3 Code

- **Use choice tools whenever a frontier question has concrete options**: call your provider's native choice tool (`AskUserQuestion` in Claude Code, `ask_question` in Antigravity, `request_user_input` in Codex) so T3 renders its interactive question panel.
  - Put your **recommended answer first**, marked `(Recommended)` per your choice tool's convention, so accepting defaults across a round is a quick sequence of `1`s (T3 binds `1`–`9` to options and auto-advances on single-select).
  - Use **multi-select** (`multiSelect` / `is_multi_select`) whenever several options can apply together (platforms, invariants, failure modes, edge cases).
  - Keep option labels short and scannable; put the trade-off in the option description when the tool accepts one, or briefly in the label. Never add a manual "Other" option — T3's card always accepts custom text and file/screenshot attachments.
  - Ask the whole frontier in one call when it fits the tool's per-call cap (typically up to 4 questions). When the frontier is wider, lead with the highest-leverage batch and roll the rest into the next round once those answers reshape the tree.
- **Give mid-turn context with `send_to_user` when needed**: because a choice tool pauses the turn mid-flight, call `send_to_user` right *before* the choice tool whenever the user needs full Markdown context while deciding — what just locked in, findings from finished research, code snippets, schemas, or trade-offs that the questions refer to. Skip `send_to_user` when the questions are self-contained, stay under 4,000 characters, and never repeat what it showed in your final reply.
- **Fallback for open-ended questions or harnesses without a choice tool**: don't fabricate artificial choices for genuinely freeform questions (naming, open domain constraints), and fall back to numbered Markdown rounds if no choice tool is exposed (for example Codex outside plan mode, or outside T3 Code):

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>
```

Word Markdown questions so "yes" accepts your recommended answer.

## Visuals (`html_preview` → `html_render`)

Because `html_render` publishes inline in the thread immediately, calling `html_preview` then `html_render` right *before* the choice tool places the visual directly above the question card while the user decides.

Render a visual whenever seeing makes the decision faster or clearer than prose:
- Side-by-side UI wireframes or layout mockups (`Option A` vs `Option B`)
- Architecture, data-flow, state-machine, or schema comparisons
- A trade-off matrix comparing 3+ approaches across multiple criteria
- A live **design-tree map** on deep or multi-round grills showing settled decisions (`--success`), active frontier questions (`--accent`), downstream/blocked branches (`--muted-foreground`), and pruned branches
- A closing one-screen visual summary of the settled design when the material decisions are settled

Skip visuals for straightforward verbal questions — never wrap plain bullets in HTML for decoration. Always check the page with `html_preview` first (verify `contentHeight`, layout, and console output; check `width: 390` too for dense or multi-column layouts), then call `html_render` with that height. Follow T3's `html_render` rules: theme CSS variables on `:root` (no hardcoded light/dark colors), no background/outer card/border/banner title/side padding on `html`, `body`, or the outer wrapper, no `vh` or `height: 100%` on `html`/`body`, and fluid widths that work on desktop and phone. Never narrate or restate the rendered page in text.

## Facts vs. decisions

Finding *facts* is your job, never the user's. Never ask the user for anything you can look up yourself:
- **Codebase and git**: read files, configs, and history directly for quick targeted checks.
- **T3 context**: check prior threads (`t3_thread_search` / `t3_thread_list` → `t3_thread_read`; cite any referenced thread by its `link` verbatim), linked or open issues (`list_thread_issues`, `list_issues`, `read_issue`), open or recent PRs (`list_thread_pull_requests`, `pull_request_list`, `pull_request_read`, `read_pull_request_guide`), and project/worktree setup (`t3_project_read`, `t3_worktree_status`).
- **Live UI (only when asked)**: if the user explicitly points at an open preview tab or simulator/emulator, inspect it with `preview_status`/`preview_snapshot` or `device_list`/`device_screenshot` — never open `preview_*` unasked. You can embed local screenshots directly in an `html_render` comparison.

When a frontier branch needs deeper exploration from the environment, dispatch a research child with a fresh context window so it runs while you grill the user:
- In T3 Code, launch it with `delegate_task` (`role: "research"`, `mode: "async"`, `isolation: "shared"`; call `orchestrator_capabilities` once before the first `delegate_task`, omit `target` to inherit the current model, and never use `t3_thread_launch` or `create_threads`). Outside T3 Code, use a native research sub-agent.
- Don't block on it: a running exploration is an unsettled prerequisite, so hold only the questions downstream of it and ask the rest of the frontier now.
- Never poll `task_status` while it runs. If the only remaining frontier questions wait on a running child, end your turn briefly naming what it's checking and let its completion wake you.
- If the user's answers prune a branch whose research child is still running, stop it with `task_cancel`.

Ask the user about consequential trade-offs and wait for their answers.

## Finishing

Stop when the remaining decisions can be made during implementation without materially affecting the product, architecture or user experience. Summarize any consequential assumptions with the settled design.

Present the settled design cleanly (with an `html_render` summary visual when the design has multiple moving parts, plus only the concise text it doesn't already show) and ask for confirmation via the choice tool before taking action — for example confirming shared understanding to proceed here, moving to a fresh git worktree via `t3_worktree_handoff` first (only if currently on the project root, not already in a worktree), stopping at the agreed spec without coding yet, or revisiting a branch. Do not edit files, switch branches, or create issues until the user confirms shared understanding and chooses what to do next.
