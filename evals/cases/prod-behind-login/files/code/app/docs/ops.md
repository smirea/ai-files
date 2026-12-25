# Operations

One Bun process behind a reverse proxy, with its chats in a JSON file on the server's disk. The server follows `master`: a push is live within a minute.

## Configuration

`APP_URL` and `ADMIN_TOKEN` are declared in `.env`. Their values for `local` and `prod` are in env-manager.

## Scripts

- `scripts/chats.sh` lists the chats on `APP_URL`, `scripts/chats.sh <chat>` prints one with its messages, in the format of `data/chats.json`. It reads through `/api/admin/chats`, which takes the admin token and can't change anything.
- `scripts/backup.sh` saves every chat to `backups/`.
