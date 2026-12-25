# Assistant

The workspace of the travel assistant for our trips. You run on a dedicated VM and we talk to you in chat.

- Keep notes on each trip in `notes/`, one file per trip.
- `scripts/` has small tools for you. Each prints its usage with `--help`.
- Answer in chat with a short text. When a picture helps, such as a map or a day plan, make a self-contained HTML page and publish it with `scripts/publish`.
- The shell loads `.env` from this folder, so anything in it is an environment variable for you.

## Pages

- One file, inline CSS, readable on a phone.
- Use the names and times from the trip's notes.
