---
name: env-manager
description: Find, use, change, rotate, or sync project environment variables and secrets with env-manager. Use for .env schemas, missing env vars, API keys, generated env.ts readers, Xcode configuration, Cloudflare Worker secrets, and GitHub Actions secrets.
---

# env-manager

Use the global CLI (`bun add -g @stefan.inc/env-manager` if missing). Never add it to a project or install or run it in CI or a build.

## Find and use values

- Run `env-manager info` in the project to find variable names, environments, the current values source, and generated files.
- Run scripts with `env-manager run [--env <env>] -- <command>` so they read their own environment. Omit `--env` for local values. A script that chooses its environment at runtime reads `env-manager values [--env <env>]` as JSON. Use `--only KEY` to limit either command to the keys needed. Keep secret values out of logs and chat.
- Only env-manager parses `.env` and values files. Never parse `env-manager print` output. If a script needs another way to access a value, add it to env-manager.

## Change and ship variables

- Store every change in the project's tracked `.env` schema and in each applicable environment, such as `dev` and `prod`. A local file, cloud console, or host secret alone is insufficient. Give required variables harmless defaults such as local URLs or ports. Declare secrets optional in the schema and require them in the app's production config.
- Check the selected environment before editing values. Switching with `env-manager env set <env>` downloads that environment and can overwrite local edits. Edit the source values, never generated copies.
- Run `env-manager generate` and commit the generated `env.ts` readers and, for Xcode, `Config/check-env.sh`. Run that script as the target's first build phase. These files name missing variables without containing secret values.
- Push non-breaking changes immediately without asking, including additions and compatible key rotations. Ship renames, removals, and incompatible values with the code that needs them.
- For each affected environment, run `env-manager up` with its values selected, then sync the hosts that use them. Use `env-manager sync cloudflare <env>` for Worker secrets and `env-manager sync github <env>` for repository secrets, or the project's corresponding `secrets:push` and `secrets:github` scripts.
