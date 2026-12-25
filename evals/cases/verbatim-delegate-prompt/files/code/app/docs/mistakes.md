# What went wrong before

- **Pickup reminders an hour early.** The job did its own date maths. Now `src/dates.ts` does it.
- **A week of missed pickups.** The import job returned early on an empty file and logged nothing.
- **Three helpers for the same address format.** Each was written because the author didn't look for the others.
- **A retry queue nobody asked for.** The task was a longer timeout. The queue took two days to remove.
- **Broken type in production.** The change was "only a rename", so the check was skipped.
- **Customers saw "ERR_STATE_4".** A status text was written inline and missed the translation.
- **Half a migration.** The agent stopped after the first table and listed the rest as next steps.
