# Product

nightshift runs the recurring jobs of one household: backups, imports, cleanups. It replaces a crontab on each machine.

- **One schedule for every machine.** Jobs live in one `jobs.ts`. A job says which machines may run it, not which one does.
- **A job runs once.** Two machines never run the same slot, even when one was asleep at the time.
- **Missed slots are caught up.** A laptop that was closed at 03:00 runs the job when it wakes, once, not once per missed slot.
- **Silence means it worked.** Only a job that failed twice in a row sends a message.
- **No server to look after.** The machines share one SQLite file on the NAS. There is no daemon elsewhere and no web UI.

Not for: work queues, jobs more often than once a minute, or more than about ten machines.
