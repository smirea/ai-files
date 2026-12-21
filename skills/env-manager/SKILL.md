---
name: env-manager
description: Find, use, change, rotate, or sync environment variables, API keys and secrets with env-manager. Use for .env schemas, missing env vars, generated env.ts readers, Xcode build settings, Cloudflare Worker secrets and GitHub Actions secrets.
---

# env-manager

[Repository](https://github.com/smirea/env-manager) · [Command reference](https://github.com/smirea/env-manager#commands) · [Source](https://github.com/smirea/env-manager/tree/master/src/commands) (`~/code/env-manager/src/commands`)

Use the global CLI (`bun add -g @stefan.inc/env-manager` if missing). Never add it to a project or install or run it in CI or a build.

## Explore without exposing secrets

Start with `env-manager info` inside the project. It reports the root, current environment, values source, stored environments, variables and outputs. Exit 3 means no managed setup was found. Use `env-manager --help` or `env-manager <command> --help` for installed options.

Read-only checks

```sh
env-manager list                                # Stored projects and shared key names
env-manager info --local | jq -r '.variables[].name'
env-manager check                               # Validate the schema and output paths
env-manager gen --check                         # Find missing or stale generated files
env-manager sync cloudflare prod --check         # Find missing Worker secrets
env-manager sync github prod --check             # Find missing repository secrets
```

Replace `prod` with the intended environment. Host checks compare names only. Use `--dry-run` instead of `--check` to preview which keys a sync would set.

Host-only variables not tied to a project (such as `devbox`'s bot credentials `APPLE_ACCOUNT_CREDENTIALS` / `GMAIL_CREDENTIALS` or device IDs like `DEVBOX_IPHONE_UDID`) live outside `env-manager` in `~/.env.local`, which `~/.zshenv` and `~/.zshrc` source automatically (inspect key names only; never print values). Machine setup notes live in `~/Settings/README.md`.

## Use values in scripts

Run `env-manager run [--env <env>] [--only KEY,OTHER_KEY] -- <command>`. Omitting `--env` reads the repo's local `.env.local` file on disk — **not** the remotely stored `local` environment. If a key exists in `env-manager values --env local` but `env-manager run` reports it missing from `.env.local`, either pass `--env local` or sync local files with `env-manager down`. A script choosing its environment at runtime can read `env-manager values --env <env> --only KEY` as JSON. Keep values out of logs and chat.

Only env-manager parses `.env` and values files. Never parse `env-manager print` output. If a script needs another way to access a value, add it to env-manager.

## Change and ship variables

- Track the [schema](https://github.com/smirea/env-manager#schema-format) in `.env` and store values in every applicable environment. Give required variables harmless defaults. Declare secrets optional and require them in production through the app's config.
- Check `environment.current` and `environment.valuesLoadedFrom` in `env-manager info` before editing the source values. [Switching environments](https://github.com/smirea/env-manager#environments) with `env-manager env set <env>` can overwrite local values and schema edits.
- Run `env-manager generate` and commit generated `env.ts` readers and Xcode's `Config/check-env.sh`. Run the latter as the target's first build phase. Never commit secret values.
- Normally push additions and compatible rotations immediately without asking. Ship renames, removals and incompatible values with the code that needs them.
- **Task-orchestrator workers** use placeholders until merge. Follow [the worker brief](../task-orchestrator/brief.md#after-the-merge) for timing. Before merge, generate locally with `env-manager gen --local` and commit the schema and readers. Never run `up`, `down`, `env set` or host sync in that worktree before merge. Afterwards load each environment's real values with `env-manager env set <env>` before applying the change and uploading. Never upload placeholders.
- For each affected environment, run `env-manager up` with its values selected, then sync the hosts that use them. Prefer the project's `secrets:push` and `secrets:github` scripts. For direct [host sync](https://github.com/smirea/env-manager#ci-and-deploys), use `env-manager sync cloudflare <env>` or `env-manager sync github <env>`. Workers require an explicit key selection. GitHub defaults to all populated keys unless narrowed by the schema or `--only`.
