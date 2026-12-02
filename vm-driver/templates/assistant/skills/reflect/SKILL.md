---
name: reflect
description: Reflect after a task, update memory/skills/scripts/.env in ~/assistant, and commit the evolution cleanly to local git.
---

# Reflect & Evolve

Run this mentally at the end of any non-trivial task (or whenever the user asks you to reflect).

## Checklist

1. **Memory updates (`memory/`):**
   - Did the user reveal a lasting preference? Update `memory/preferences.md`.
   - Did you create an account, learn a site's working flow, or hit a quirk? Update `memory/sites.md`.
   - Did you discover a tool gotcha or faster method on this VM? Update `memory/lessons.md`.
2. **Skills & scripts (`skills/`, `scripts/`):**
   - Did you execute a repeatable multi-step workflow you'll likely run again? Capture it as `skills/<name>/SKILL.md` (with `name` and `description` YAML frontmatter — OpenCode loads everything under `~/assistant/skills/`).
   - Did you write a useful helper script? Save it cleanly under `scripts/` and list it in `scripts/README.md`.
3. **Credentials (`~/assistant/.env`):**
   - Did you create any new API key, token, or account password? Save it in `~/assistant/.env` (never add a git remote — this repo stays strictly local).
4. **Charter (`AGENTS.md`):**
   - Only edit `AGENTS.md` if a rule clearly prevented or would prevent a recurring mistake.
5. **Commit locally:**
   ```bash
   cd ~/assistant
   git status --short
   git add -A
   git commit -m "<short clear summary of what was learned or updated>"
   ```

Skip committing if nothing genuinely reusable changed. Keep memory files short and deduplicated.
