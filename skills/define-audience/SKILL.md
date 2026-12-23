---
name: define-audience
description: Grill the user to define or refine a repo's target audience and write a concise Audience section at the top of AGENTS.md (plus align contradicting repo instructions). Run only when the user invokes it.
disable-model-invocation: true
argument-hint: "[optional initial audience notes]"
---

Initial notes: $ARGUMENTS

Define or refine this repo's `# Audience` section at the top of root `AGENTS.md` so every developer and agent anchors product and engineering decisions to the real audience and stops building beyond it. Stay strictly in docs and repo instructions — do not change application code.

## 1. Read the repo first

Before asking anything, inspect the repo so you never ask facts you can already see:
- Read root `AGENTS.md`, `README.md`, child `**/AGENTS.md`, `.agents/` (including `.agents/task-orchestrator.md` and local skills like `feedback-accessibility`), and top-level layout (`package.json`, `apps/`, etc.).
- Note what kind of project this is (multi-platform app, web app, personal CLI, library, internal tool), which platforms/clients exist, whether `# Audience` already exists, and any existing instruction lines that may clash with common audience boundaries (reduced-motion rules, WCAG/VoiceOver rationales, i18n, legacy support, public-web claims).
- Absorb any initial notes from `$ARGUMENTS` (or the rest of the user's message if the harness didn't expand it) and never re-ask what they already settled.

## 2. Grill in tight frontier rounds

Read and follow `~/code/ai-files/skills/t3-grill/SKILL.md` for round mechanics (frontier batches up to 4 questions, native choice tools with `(Recommended)` first, multi-select for compatible constraints, `send_to_user` before confirmation, Markdown fallback when no choice tool exists). Skip HTML visuals and worktree handoffs — keep it fast (**1–3 rounds**).

Adapt to the repo type and ask only the open dimensions that actually change engineering or UX trade-offs (skip what doesn't apply — e.g. don't ask a personal CLI about workspace permissions or mobile web):
- **Who & scale:** Real users (just Stefan, small trusted groups, team, general public, devs/agents) and the scale to optimize for and stop optimizing past.
- **Access, trust & guardrails:** Public vs. private/invite-only; inside the app, flat trust vs. pragmatic anti-footgun guardrails vs. adversarial security; whether to skip RBAC, moderation, audit logs, or public/unauthenticated surfaces (SEO, anonymous share links, marketing chrome).
- **Technical fluency & agents:** Dev/builder-only vs. tech-forward vs. builder-configured with non-techy everyday users; where dev jargon belongs; if agents participate, whether they are shared, transparent teammates or private tools.
- **Platforms & parity:** Which clients/surfaces actually matter (desktop web, mobile web as a first-class client, native iOS/iPad, macOS/CLI) and parity expectations (outcome parity with idiomatic platform UX vs. primary + companion).
- **Accessibility:** Whether to target able-bodied users and skip accessibility for its own sake (screen readers, WCAG, colorblindness, reduced motion), while keeping narrow instrumentation exceptions explicit (e.g. `feedback-accessibility` for Feedback Engine tap targeting).
- **Environment, language & connectivity:** English-only UI / no i18n (keeping practical ergonomics like currency, unit, or timezone conversions where relevant); modern hardware, evergreen browsers, and current OS versions only; online-first vs. brief-drop resilience vs. offline read-only caching (plus mobile Low Data Mode) vs. full offline-first sync.

Bundle compatible constraints and non-goals into a single multi-select question (with `(Recommended)` on inferred defaults) so the user can toggle them in one shot. Use a follow-up round only for downstream choices unlocked by Round 1 (e.g. cross-platform parity once surfaces are settled, agent role, offline priorities) and to confirm aligning contradicting repo instructions. Stop as soon as remaining details wouldn't materially change how contributors build.

## 3. Sweep repo instructions for contradictions

Before drafting, scan `AGENTS.md`, `**/AGENTS.md`, `.agents/**`, `CLAUDE.md`, `README.md`, and `**/README.md` for lines that directly contradict the settled audience (for example: `respect reduced motion` in `# Interaction design` or `.agents/task-orchestrator.md`, VoiceOver justifications in client `AGENTS.md`, or conflicting README promises). Plan minimal, surgical doc edits to align them in the same pass.

## 4. Draft `# Audience`

Match this exact structure, tone, and brevity:
- **Placement:** Top of root `AGENTS.md` (before `# Stack` or other sections). Create `AGENTS.md` if missing, or replace an existing `# Audience` section in place.
- **Shape & length:** One 1–2 sentence framing paragraph naming the real users (with concrete examples) and ending with the anchoring rule (`Anchor product and engineering decisions to this audience and don't build beyond it.`), followed by **2–6 tight bold-labeled bullets** (fewer for a simple personal tool/CLI; never pad). Keep the whole section to one screenful (~100–350 words) — never a PRD, feature spec, or fictional persona blurb.
- **Tone:** Direct, operational, zero fluff. Pair what to optimize for with explicit **what to skip** boundaries (enterprise patterns, org hierarchies, moderation, audit logs, public/SEO surfaces, i18n, legacy fallbacks, general accessibility, offline conflict-resolution sync).
- **Target vs. current state:** If an agreed boundary describes a role or capability not yet implemented in the repo (such as workspace admins or offline caching), phrase it as target guidance rather than claiming an unbuilt mechanism already exists.
- **Provenance comment:** Immediately after the `# Audience` section, add a one-line HTML comment per global rules:
  `<!-- Recorded by <harness>/<model> (<effort>) at the user's request. Scope: repo-wide product and engineering assumptions for <project>, so contributors optimize for <real audience> instead of adding <main skipped overhead>. -->`

## 5. Preview and confirm before writing

Show the exact proposed `# Audience` Markdown block verbatim, followed by a short bullet list of any contradicting doc lines you plan to align:
- In T3 Code, send the draft with `send_to_user` right before the choice tool (do not repeat it in your final reply). Outside T3 Code, print it directly before asking.
- Confirm via the choice tool, matching the current git branch (never create or switch branches unless asked):
  - On the default branch (`master`/`main`): `(Recommended) Looks right — write files, commit and push`
  - On a non-default branch: `(Recommended) Looks right — write files, commit and push on <branch>`
  - `Write files locally without committing`
  - `Stop here — keep the draft without editing files`

If the user requests tweaks, revise cleanly and apply.

## 6. Apply and finish

- Edit root `AGENTS.md` and every confirmed contradicting doc file. Leave application code untouched.
- Check `git diff` to verify only the audience and aligned instruction lines changed and no contradiction was missed.
- If committing/pushing: stage only the doc files you changed, commit on the current branch with a concise conventional commit signed with `(by <harness>/<model-kebab-case>)` (e.g. `docs: define target audience in AGENTS.md (by ...)`), push once, and skip opening a PR (docs-only change) unless the user asks.
- Close with a brief summary of the files updated and the commit hash (if committed).
