# Runner

Every machine wakes once a minute (launchd or systemd) and runs `nightshift run`:

1. Work out the latest slot of every job from its schedule.
2. Skip the slots the journal already has as done.
3. Claim a slot by inserting its lease. The insert fails if another machine holds it, so only one wins.
4. Run the command, then write the exit code and the last 50 lines of output to the journal.

A lease lasts as long as the job's `timeout`. If a machine dies mid-job, the lease runs out and the next machine to wake takes the slot over. Jobs must therefore be safe to run again.

The journal keeps one row per slot. `nightshift log` reads it.
