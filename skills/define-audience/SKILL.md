---
name: define-audience
description: Grill the user to define or refine a repo's target audience (optionally starting from another project's audience), distill out contradictions and redundancies, and write a concise Audience section at the top of AGENTS.md (plus align contradicting repo instructions). Run only when the user invokes it.
disable-model-invocation: true
argument-hint: "[optional initial notes or reference repo]"
---

Initial notes: $ARGUMENTS

Define or refine this repo's `# Audience` section at the top of root `AGENTS.md` so every developer and agent anchors product and engineering decisions to the real audience and stops building beyond it. Stay strictly in docs and repo instructions — do not change application code.

## 1. Read the repo and scan other projects for existing audiences

Before asking anything, inspect this repo and check for reusable starting points:
- Read root `AGENTS.md`, `README.md`, child `**/AGENTS.md`, `.agents/` (including `.agents/task-orchestrator.md` and local skills like `feedback-accessibility`), and top-level layout (`package.json`, `apps/`, etc.) so you never ask facts you can already see.
- Note the project type (multi-platform app, web app, personal CLI, library, internal tool), existing clients/platforms, whether `# Audience` already exists, and any instruction lines likely to clash with common audience boundaries (reduced-motion rules, WCAG/VoiceOver rationales, i18n, legacy support, public-web claims).
- Absorb any initial notes or reference repo named in `$ARGUMENTS` (or the rest of the user's message if the harness didn't expand it).
- Unless the user already named a reference repo or you are refining an existing `# Audience` in this repo, quickly scan other local repos for existing `# Audience` sections (e.g., `rg -l -m 1 '^#{1,2}\s+Audience\b' ~/code/*/AGENTS.md 2>/dev/null`, plus sibling directories of the current checkout if outside `~/code`, or `t3_project_list` roots when in T3 Code), excluding the current repo (even when running in a worktree).

## 2. Offer existing audiences as a starting point

If other repos have `# Audience` sections (and the user didn't already pick one):
- Sort matches by most recently updated `AGENTS.md` (or closest fit to this repo's shape), keeping the top 4–5 if there are many, and read each briefly so you can write a crisp 1-line gist per project.
- Before grilling, ask with the choice tool whether to start fresh, start from one of the discovered projects (showing each project name + 1-line gist), or point to another project via custom input. Put the closest fit (or `Start fresh from this repo` if none fits) first as `(Recommended)`.
- If the user selects or points to another project, read its `# Audience` in full as a **starting draft** — never copy it blindly. Adapt it to this repo's actual structure and focus grilling on the deltas, mismatches, and cuts.
- If no other repos have `# Audience`, skip this step and go straight to Step 3.

## 3. Grill to the essence in tight frontier rounds

Read and follow `~/code/ai-files/skills/t3-grill/SKILL.md` for round mechanics (frontier batches up to 4 questions, native choice tools with `(Recommended)` first, multi-select for compatible constraints, `send_to_user` before confirmation, Markdown fallback when no choice tool exists). Skip HTML visuals and worktree handoffs — keep it fast (**1–3 rounds**, adding a quick follow-up only to resolve a real contradiction).

Adapt to the repo type and ask only the open dimensions that actually change engineering or UX trade-offs (skip what doesn't apply — e.g. don't ask a personal CLI about workspace permissions or mobile web):
- **Who & scale:** Real users (just Stefan, small trusted groups, team, general public, devs/agents) and the scale to optimize for and stop optimizing past.
- **Access, trust & guardrails:** Public vs. private/invite-only; inside the app, flat trust vs. pragmatic anti-footgun guardrails vs. adversarial security; whether to skip RBAC, moderation, audit logs, or public/unauthenticated surfaces (SEO, anonymous share links, marketing chrome).
- **Technical fluency & agents:** Dev/builder-only vs. tech-forward vs. builder-configured with non-techy everyday users; where dev jargon belongs; if agents participate, whether they are shared, transparent teammates or private tools.
- **Platforms & parity:** Which clients/surfaces actually matter (desktop web, mobile web as a first-class client, native iOS/iPad, macOS/CLI) and parity expectations (outcome parity with idiomatic platform UX vs. primary + companion).
- **Accessibility:** Whether to target able-bodied users and skip accessibility for its own sake (screen readers, WCAG, colorblindness, reduced motion), while keeping narrow instrumentation exceptions explicit (e.g. `feedback-accessibility` for Feedback Engine tap targeting).
- **Environment, language & connectivity:** English-only UI / no i18n (keeping practical ergonomics like currency, unit, or timezone conversions where relevant); modern hardware, evergreen browsers, and current OS versions only; online-first vs. brief-drop resilience vs. offline read-only caching (plus mobile Low Data Mode) vs. full offline-first sync.

Bundle compatible constraints and non-goals into a single multi-select question (with `(Recommended)` on inferred defaults) so the user can toggle them in one shot.

**Actively cross-check and drill down as you grill:**
- Never passively transcribe answers. Cross-check every answer against earlier answers, the starting-point audience, and the repo's actual structure and docs.
- **Challenge contradictions immediately** instead of papering over them with vague hedges (e.g. flat trust vs. admin-only deletes, "no offline" vs. spotty travel connections, non-techy users vs. dev jargon in main UI, skipping accessibility vs. VoiceOver/reduced-motion promises, or an audience that omits an existing client like `apps/ios/`). Name the tension directly and get a clean resolution.
- **Collapse redundancies into the underlying principle:** When several preferences point to the same root rule, propose the sharper general rule and cut the duplicates. Keep drilling until you hit the irreducible essence — stop once every real tension is resolved and remaining details wouldn't change what contributors build or skip.

## 4. Audit the audience and sweep repo instructions

Before showing the draft, run a strict three-part check:
1. **Internal contradictions:** Verify no two bullets or clauses pull in opposite directions. If a genuine tension remains, ask one sharp question to resolve it rather than writing a blurry compromise.
2. **Redundancies & essence:** Merge overlapping points, cut any rule already implied by a stronger one, and strip generic platitudes ("fast, clean, intuitive"). Every remaining sentence must pass one test: *What concrete product or engineering decision does this settle, or what overhead does it let contributors skip?* Cut anything that fails.
3. **Repo instruction contradictions:** Scan `AGENTS.md`, `**/AGENTS.md`, `.agents/**`, `CLAUDE.md`, `README.md`, and `**/README.md` for lines that directly contradict the distilled audience (for example: `respect reduced motion` in `# Interaction design` or `.agents/task-orchestrator.md`, VoiceOver justifications in client `AGENTS.md`, or conflicting README promises). Plan minimal, surgical doc edits to align them in the same pass.

## 5. Draft `# Audience`

Match this exact structure, tone, and brevity:
- **Placement:** Top of root `AGENTS.md` (before `# Stack` or other sections). Create `AGENTS.md` if missing, or replace an existing `# Audience` section in place.
- **Shape & length:** One 1–2 sentence framing paragraph naming the real users (with concrete examples) and ending with the anchoring rule (`Anchor product and engineering decisions to this audience and don't build beyond it.`), followed by **2–6 tight bold-labeled bullets** (fewer for a simple personal tool/CLI; never pad). Keep the whole section to one screenful (~100–350 words) — never a PRD, feature spec, or fictional persona blurb.
- **Tone:** Direct, operational, zero fluff. Pair what to optimize for with explicit **what to skip** boundaries (enterprise patterns, org hierarchies, moderation, audit logs, public/SEO surfaces, i18n, legacy fallbacks, general accessibility, offline conflict-resolution sync).
- **Target vs. current state:** If an agreed boundary describes a role or capability not yet implemented in the repo (such as workspace admins or offline caching), phrase it as target guidance rather than claiming an unbuilt mechanism already exists.
- **Provenance comment:** Immediately after the `# Audience` section, add a one-line HTML comment per global rules:
  `<!-- Recorded by <harness>/<model> (<effort>) at the user's request. Scope: repo-wide product and engineering assumptions for <project>, so contributors optimize for <real audience> instead of adding <main skipped overhead>. -->`

## 6. Preview and confirm before writing

Show the exact proposed `# Audience` Markdown block verbatim, followed by a short bullet list of any contradicting doc lines you plan to align:
- In T3 Code, send the draft with `send_to_user` right before the choice tool (do not repeat it in your final reply). Outside T3 Code, print it directly before asking.
- Confirm via the choice tool, matching the current git branch (never create or switch branches unless asked):
  - On the default branch (`master`/`main`): `(Recommended) Looks right — write files, commit and push`
  - On a non-default branch: `(Recommended) Looks right — write files, commit and push on <branch>`
  - `Write files locally without committing`
  - `Stop here — keep the draft without editing files`

If the user requests tweaks, re-run the Step 4 contradiction/redundancy check on the revised wording, then apply cleanly.

## 7. Apply and finish

- Edit root `AGENTS.md` and every confirmed contradicting doc file. Leave application code untouched.
- Check `git diff` to verify only the audience and aligned instruction lines changed and no contradiction was missed.
- If committing/pushing: stage only the doc files you changed, commit on the current branch with a concise conventional commit signed with `(by <harness>/<model-kebab-case>)` (e.g. `docs: define target audience in AGENTS.md (by ...)`), push once, and skip opening a PR (docs-only change) unless the user asks.
- Close with a brief summary of the files updated and the commit hash (if committed).
